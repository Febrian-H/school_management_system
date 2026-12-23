"""Weekly class timetable routes."""
import datetime

import mysql.connector
from flask import request, session

BASE = """
    SELECT {cols}
    FROM Teaching te
    JOIN Class c ON c.ClassID = te.ClassID
    JOIN AcademicYear y ON y.AcademicYearID = c.AcademicYearID AND y.IsActive = TRUE
    JOIN Subject s ON s.SubjectID = te.SubjectID
    JOIN Teacher t ON t.TeacherNumber = te.TeacherID
    JOIN User u ON u.UserID = t.UserID
"""
COLS = """tt.TimetableID AS id, tt.TeachingID AS teaching_id, tt.DayOfWeek AS day,
    TIME_FORMAT(tt.StartTime, '%H:%i') AS start, TIME_FORMAT(tt.EndTime, '%H:%i') AS end,
    tt.Room AS room, c.ClassID AS class_id, c.ClassName AS class_name,
    s.SubjectName AS subject, CONCAT(u.FirstName, ' ', u.LastName) AS teacher"""
ENROLLED = """
    JOIN StudentSubject ss ON ss.TeachingID = te.TeachingID
    JOIN ClassPlacement cp ON cp.ClassPlacementID = ss.ClassPlacementID AND cp.Status = 'Active'
    JOIN Student st ON st.StudentNumber = cp.StudentID
    JOIN User su ON su.UserID = st.UserID
"""


def register_timetable(app, get_db, require_role, json_ok, json_error):
    def run(work):
        conn = get_db()
        cursor = conn.cursor(dictionary=True)
        try:
            result = work(cursor)
            conn.commit()
            return result
        except mysql.connector.Error as exc:
            conn.rollback()
            return json_error("Database error: " + str(exc), 500)
        finally:
            cursor.close()
            conn.close()

    def parse_slot(body):
        try:
            day = int(body["day"])
            start = datetime.datetime.strptime(str(body["start"])[:5], "%H:%M").time()
            end = datetime.datetime.strptime(str(body["end"])[:5], "%H:%M").time()
        except (KeyError, TypeError, ValueError):
            return None, json_error("Choose a day, start time and end time.")
        if not 1 <= day <= 6 or start >= end:
            return None, json_error("The end time must be after the start time.")
        room = str(body.get("room") or "").strip()[:30] or None
        return {"day": day, "start": start, "end": end, "room": room}, None

    def clash_message(cursor, teaching_id, day, start, end, room, ignore_id):
        cursor.execute(
            """
            SELECT te.TeacherID, te.ClassID, c.AcademicYearID
            FROM Teaching te
            JOIN Class c ON c.ClassID = te.ClassID
            WHERE te.TeachingID = %s
            """,
            (teaching_id,),
        )
        target = cursor.fetchone()
        if not target:
            return json_error("That subject assignment does not exist.", 404)
        cursor.execute(
            """
            SELECT te.ClassID, te.TeacherID, tt.Room
            FROM Timetable tt
            JOIN Teaching te ON te.TeachingID = tt.TeachingID
            JOIN Class c ON c.ClassID = te.ClassID
            WHERE c.AcademicYearID = %s
              AND tt.DayOfWeek = %s
              AND tt.StartTime < %s
              AND tt.EndTime > %s
              AND tt.TimetableID <> %s
              AND (
                    te.ClassID = %s
                    OR te.TeacherID = %s
                    OR (%s IS NOT NULL AND tt.Room IS NOT NULL AND LOWER(tt.Room) = LOWER(%s))
              )
            LIMIT 1
            """,
            (
                target["AcademicYearID"],
                day,
                end,
                start,
                ignore_id or 0,
                target["ClassID"],
                target["TeacherID"],
                room,
                room,
            ),
        )
        clash = cursor.fetchone()
        if not clash:
            return None
        if clash["ClassID"] == target["ClassID"]:
            who = "this class already has a lesson"
        elif clash["TeacherID"] == target["TeacherID"]:
            who = "this teacher already has a lesson"
        else:
            who = "that room is already booked"
        return json_error("Clash: " + who + " at that time.", 409)

    @app.route("/api/timetable", methods=["GET"])
    def api_get_timetable():
        denied = require_role(["Admin", "Teacher", "Student", "Guardian"])
        if denied:
            return denied
        role, number = session["role"], session.get("role_number")
        cols, joins, where, params = COLS, "", "", ()
        if role == "Teacher":
            where, params = "WHERE te.TeacherID = %s", (number,)
        elif role == "Student":
            joins, where, params = ENROLLED, "WHERE st.StudentNumber = %s", (number,)
        elif role == "Guardian":
            cols += ", CONCAT(su.FirstName, ' ', su.LastName) AS child, st.StudentNumber AS student_number"
            joins = ENROLLED + " JOIN StudentGuardian sg ON sg.StudentNumber = st.StudentNumber"
            where, params = "WHERE sg.GuardianNumber = %s", (number,)
        elif role == "Admin" and request.args.get("class_id"):
            try:
                class_id = int(request.args.get("class_id"))
            except (TypeError, ValueError):
                return json_error("Choose a valid class.")
            where, params = "WHERE c.ClassID = %s", (class_id,)

        def work(cursor):
            sql = BASE.format(cols=cols) + " JOIN Timetable tt ON tt.TeachingID = te.TeachingID "
            cursor.execute(
                sql + joins + " " + where + " ORDER BY tt.DayOfWeek, tt.StartTime, c.ClassName",
                params,
            )
            data = {"lessons": cursor.fetchall()}
            if role == "Admin":
                cursor.execute(
                    BASE.format(cols="""te.TeachingID AS id, te.ClassID AS class_id,
                        CONCAT(c.ClassName, ' - ', s.SubjectName, ' (', u.FirstName, ' ', u.LastName, ')') AS label""")
                    + " ORDER BY label"
                )
                data["teachings"] = cursor.fetchall()
                cursor.execute(
                    """
                    SELECT c.ClassID AS id, c.ClassName AS name
                    FROM Class c
                    JOIN AcademicYear y ON y.AcademicYearID = c.AcademicYearID AND y.IsActive = TRUE
                    ORDER BY c.ClassName
                    """
                )
                data["classes"] = cursor.fetchall()
            elif role == "Guardian":
                cursor.execute(
                    """
                    SELECT st.StudentNumber AS id, CONCAT(su.FirstName, ' ', su.LastName) AS name
                    FROM StudentGuardian sg
                    JOIN Student st ON st.StudentNumber = sg.StudentNumber
                    JOIN User su ON su.UserID = st.UserID
                    WHERE sg.GuardianNumber = %s
                    ORDER BY name
                    """,
                    (number,),
                )
                data["children"] = cursor.fetchall()
            return json_ok(data=data)

        return run(work)

    @app.route("/api/timetable", methods=["POST"])
    def api_create_lesson():
        denied = require_role(["Admin"])
        if denied:
            return denied
        body = request.get_json(silent=True) or {}
        slot, error = parse_slot(body)
        if error:
            return error
        try:
            teaching_id = int(body["teaching_id"])
        except (KeyError, TypeError, ValueError):
            return json_error("Choose a subject, day, start time and end time.")

        def work(cursor):
            clash = clash_message(cursor, teaching_id, slot["day"], slot["start"], slot["end"], slot["room"], 0)
            if clash:
                return clash
            cursor.execute(
                """
                INSERT INTO Timetable (TeachingID, DayOfWeek, StartTime, EndTime, Room)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (teaching_id, slot["day"], slot["start"], slot["end"], slot["room"]),
            )
            return json_ok(message="Lesson added.", status_code=201)

        return run(work)

    @app.route("/api/timetable/<int:lesson_id>", methods=["PUT"])
    def api_update_lesson(lesson_id):
        denied = require_role(["Admin"])
        if denied:
            return denied
        body = request.get_json(silent=True) or {}
        slot, error = parse_slot(body)
        if error:
            return error

        def work(cursor):
            cursor.execute("SELECT TeachingID FROM Timetable WHERE TimetableID = %s", (lesson_id,))
            current = cursor.fetchone()
            if not current:
                return json_error("That lesson was already removed.", 404)
            teaching_id = current["TeachingID"]
            if body.get("teaching_id") not in (None, ""):
                try:
                    teaching_id = int(body["teaching_id"])
                except (TypeError, ValueError):
                    return json_error("Choose a subject, day, start time and end time.")
            clash = clash_message(cursor, teaching_id, slot["day"], slot["start"], slot["end"], slot["room"], lesson_id)
            if clash:
                return clash
            cursor.execute(
                """
                UPDATE Timetable
                SET TeachingID = %s, DayOfWeek = %s, StartTime = %s, EndTime = %s, Room = %s
                WHERE TimetableID = %s
                """,
                (teaching_id, slot["day"], slot["start"], slot["end"], slot["room"], lesson_id),
            )
            return json_ok(message="Lesson updated.")

        return run(work)

    @app.route("/api/timetable/<int:lesson_id>", methods=["DELETE"])
    def api_delete_lesson(lesson_id):
        denied = require_role(["Admin"])
        if denied:
            return denied

        def work(cursor):
            cursor.execute("DELETE FROM Timetable WHERE TimetableID = %s", (lesson_id,))
            if cursor.rowcount == 0:
                return json_error("That lesson was already removed.", 404)
            return json_ok(message="Lesson removed.")

        return run(work)
