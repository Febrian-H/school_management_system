"""Calendar timetable routes. Each Timetable row is one dated lesson."""
import datetime
import uuid

import mysql.connector
from flask import request, session

# A lesson "a" clashes with "b" when they overlap and share a teacher, a room, or a class.
# Two electives of one class may run in parallel if no active student takes both.
CONFLICT_SQL = """
    SELECT a.LessonDate AS day, ta.TeacherID = tb.TeacherID AS same_teacher,
           ta.ClassID = tb.ClassID AS same_class
    FROM Timetable a
    JOIN Teaching ta ON ta.TeachingID = a.TeachingID
    JOIN Subject sa ON sa.SubjectID = ta.SubjectID
    JOIN Timetable b ON b.LessonDate = a.LessonDate AND b.TimetableID <> a.TimetableID
         AND b.StartTime < a.EndTime AND b.EndTime > a.StartTime
    JOIN Teaching tb ON tb.TeachingID = b.TeachingID
    JOIN Subject sb ON sb.SubjectID = tb.SubjectID
    WHERE {where} AND (
        ta.TeacherID = tb.TeacherID
        OR (a.Room IS NOT NULL AND a.Room = b.Room)
        OR (ta.ClassID = tb.ClassID AND (sa.IsCore OR sb.IsCore OR EXISTS (
            SELECT 1 FROM StudentSubject x
            JOIN StudentSubject y ON y.ClassPlacementID = x.ClassPlacementID
            JOIN ClassPlacement p ON p.ClassPlacementID = x.ClassPlacementID AND p.Status = 'Active'
            WHERE x.TeachingID = a.TeachingID AND y.TeachingID = b.TeachingID)))
    )
    ORDER BY a.LessonDate LIMIT 1
"""


class Rejected(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.message, self.status = message, status


def lock_timetable(cursor):
    """Serialise timetable changes. Released when the connection closes."""
    cursor.execute("SELECT GET_LOCK('sms_timetable', 10) AS got")
    if cursor.fetchone()["got"] != 1:
        raise mysql.connector.Error(msg="Timetable is busy, please try again.")


def _describe(clash):
    if not clash:
        return None
    if clash["same_teacher"]:
        who = "the teacher already has a lesson"
    elif clash["same_class"]:
        who = "the class (or a student in it) already has a lesson"
    else:
        who = "the room is already booked"
    return "Timetable clash on " + str(clash["day"]) + ": " + who + " at that time."


def teaching_conflict(cursor, teaching_id):
    """Clash message for the upcoming lessons of one teaching assignment, or None."""
    cursor.execute(
        CONFLICT_SQL.format(where="a.TeachingID = %s AND a.LessonDate >= CURDATE()"),
        (teaching_id,),
    )
    return _describe(cursor.fetchone())


def lessons_outside_year(cursor):
    """True if any lesson falls outside the academic year of its class."""
    cursor.execute(
        """
        SELECT 1 FROM Timetable tt
        JOIN Teaching te ON te.TeachingID = tt.TeachingID
        JOIN Class c ON c.ClassID = te.ClassID
        JOIN AcademicYear y ON y.AcademicYearID = c.AcademicYearID
        WHERE tt.LessonDate NOT BETWEEN y.DateStart AND y.DateEnd LIMIT 1
        """
    )
    return cursor.fetchone() is not None


def _date(value):
    try:
        return datetime.date.fromisoformat(str(value))
    except ValueError:
        raise Rejected("Choose a valid date.")


def _slot(body):
    try:
        teaching_id = int(body["teaching_id"])
        start = datetime.datetime.strptime(str(body["start"])[:5], "%H:%M").time()
        end = datetime.datetime.strptime(str(body["end"])[:5], "%H:%M").time()
    except (KeyError, TypeError, ValueError):
        raise Rejected("Choose a subject, date, start time and end time.")
    if start >= end:
        raise Rejected("The end time must be after the start time.")
    room = " ".join(str(body.get("room") or "").split())
    if len(room) > 30:
        raise Rejected("Room must be 30 characters or fewer.")
    return teaching_id, _date(body.get("date")), start, end, room or None


def _year_bounds(cursor, teaching_id):
    cursor.execute(
        """
        SELECT y.DateStart, y.DateEnd FROM Teaching te
        JOIN Class c ON c.ClassID = te.ClassID
        JOIN AcademicYear y ON y.AcademicYearID = c.AcademicYearID
        WHERE te.TeachingID = %s
        """,
        (teaching_id,),
    )
    row = cursor.fetchone()
    if not row:
        raise Rejected("That subject assignment does not exist.", 404)
    return row["DateStart"], row["DateEnd"]


def _check_dates(dates, bounds):
    if min(dates) < bounds[0] or max(dates) > bounds[1]:
        raise Rejected(f"Lessons must fall within the academic year ({bounds[0]} to {bounds[1]}).")


def _check_clash(cursor, ids):
    marks = ", ".join(["%s"] * len(ids))
    cursor.execute(CONFLICT_SQL.format(where=f"a.TimetableID IN ({marks})"), tuple(ids))
    message = _describe(cursor.fetchone())
    if message:
        raise Rejected(message, 409)


def _targets(cursor, lesson_id, scope):
    cursor.execute("SELECT * FROM Timetable WHERE TimetableID = %s", (lesson_id,))
    current = cursor.fetchone()
    if not current:
        raise Rejected("That lesson was already removed.", 404)
    if scope == "one":
        return current, [current]
    if scope not in ("following", "all"):
        raise Rejected("Unknown change scope.")
    since = current["LessonDate"] if scope == "following" else datetime.date.min.replace(year=1000)
    cursor.execute(
        "SELECT * FROM Timetable WHERE SeriesID = %s AND LessonDate >= %s",
        (current["SeriesID"], since),
    )
    return current, cursor.fetchall()


def register_timetable(app, get_db, require_role, json_ok, json_error):
    def run(work, write=True):
        conn = get_db()
        cursor = conn.cursor(dictionary=True)
        try:
            if write:
                lock_timetable(cursor)
            result = work(cursor)
            conn.commit()
            return result
        except Rejected as exc:
            conn.rollback()
            return json_error(exc.message, exc.status)
        except mysql.connector.Error as exc:
            conn.rollback()
            return json_error("Database error: " + str(exc), 500)
        finally:
            cursor.close()
            conn.close()

    @app.route("/api/timetable", methods=["GET"])
    def api_get_timetable():
        denied = require_role(["Admin", "Teacher", "Student", "Guardian"])
        if denied:
            return denied
        role, number = session["role"], session.get("role_number")

        def work(cursor):
            first, last = _date(request.args.get("from")), _date(request.args.get("to"))
            if not 0 <= (last - first).days <= 62:
                raise Rejected("Choose a date range of up to two months.")
            where, params = ["tt.LessonDate BETWEEN %s AND %s"], [first, last]
            enrolled = """EXISTS (SELECT 1 FROM StudentSubject ss
                JOIN ClassPlacement cp ON cp.ClassPlacementID = ss.ClassPlacementID
                     AND cp.Status IN ('Active', 'Completed')
                WHERE ss.TeachingID = te.TeachingID AND cp.StudentID {})"""
            if role == "Teacher":
                where.append("te.TeacherID = %s")
                params.append(number)
            elif role == "Student":
                where.append(enrolled.format("= %s"))
                params.append(number)
            elif role == "Guardian":
                sql = "IN (SELECT StudentNumber FROM StudentGuardian WHERE GuardianNumber = %s"
                params.append(number)
                if request.args.get("student"):
                    sql += " AND StudentNumber = %s"
                    params.append(request.args["student"])
                where.append(enrolled.format(sql + ")"))
            elif request.args.get("class_id"):
                where.append("te.ClassID = %s")
                params.append(request.args["class_id"])
            cursor.execute(
                """
                SELECT tt.TimetableID AS id, tt.TeachingID AS teaching_id, tt.LessonDate AS date,
                       TIME_FORMAT(tt.StartTime, '%H:%i') AS start,
                       TIME_FORMAT(tt.EndTime, '%H:%i') AS end, tt.Room AS room,
                       c.ClassName AS class_name, s.SubjectID AS subject_id, s.SubjectName AS subject,
                       CONCAT(u.FirstName, ' ', u.LastName) AS teacher
                FROM Timetable tt
                JOIN Teaching te ON te.TeachingID = tt.TeachingID
                JOIN Class c ON c.ClassID = te.ClassID
                JOIN Subject s ON s.SubjectID = te.SubjectID
                JOIN Teacher t ON t.TeacherNumber = te.TeacherID
                JOIN User u ON u.UserID = t.UserID
                WHERE """ + " AND ".join(where) + " ORDER BY tt.LessonDate, tt.StartTime, c.ClassName",
                tuple(params),
            )
            lessons = cursor.fetchall()
            for lesson in lessons:
                lesson["date"] = str(lesson["date"])
            data = {"lessons": lessons}
            if role == "Admin":
                cursor.execute(
                    """
                    SELECT te.TeachingID AS id, y.DateStart AS year_start, y.DateEnd AS year_end,
                           CONCAT(y.YearName, ': ', c.ClassName, ' - ', s.SubjectName,
                                  ' (', u.FirstName, ' ', u.LastName, ')') AS label
                    FROM Teaching te
                    JOIN Class c ON c.ClassID = te.ClassID
                    JOIN AcademicYear y ON y.AcademicYearID = c.AcademicYearID
                    JOIN Subject s ON s.SubjectID = te.SubjectID
                    JOIN Teacher t ON t.TeacherNumber = te.TeacherID
                    JOIN User u ON u.UserID = t.UserID
                    ORDER BY y.DateStart, c.ClassName, s.SubjectName
                    """
                )
                data["teachings"] = cursor.fetchall()
                for row in data["teachings"]:
                    row["year_start"], row["year_end"] = str(row["year_start"]), str(row["year_end"])
                cursor.execute(
                    """
                    SELECT c.ClassID AS id, CONCAT(c.ClassName, ' (', y.YearName, ')') AS name
                    FROM Class c JOIN AcademicYear y ON y.AcademicYearID = c.AcademicYearID
                    ORDER BY y.DateStart, c.ClassName
                    """
                )
                data["classes"] = cursor.fetchall()
            return json_ok(data=data)

        return run(work, write=False)

    @app.route("/api/timetable", methods=["POST"])
    def api_create_lesson():
        denied = require_role(["Admin"])
        if denied:
            return denied
        body = request.get_json(silent=True) or {}

        def work(cursor):
            teaching_id, day, start, end, room = _slot(body)
            until = _date(body["repeat_until"]) if body.get("repeat_until") else day
            if until < day:
                raise Rejected("The repeat date must be on or after the first lesson.")
            bounds = _year_bounds(cursor, teaching_id)
            _check_dates([day, until], bounds)
            series, ids = uuid.uuid4().hex, []
            while day <= until:
                cursor.execute(
                    """
                    INSERT INTO Timetable (TeachingID, SeriesID, LessonDate, StartTime, EndTime, Room)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (teaching_id, series, day, start, end, room),
                )
                ids.append(cursor.lastrowid)
                day += datetime.timedelta(weeks=1)
            _check_clash(cursor, ids)
            return json_ok(message=f"Added {len(ids)} lesson(s).", status_code=201)

        return run(work)

    @app.route("/api/timetable/<int:lesson_id>", methods=["PUT"])
    def api_update_lesson(lesson_id):
        denied = require_role(["Admin"])
        if denied:
            return denied
        body = request.get_json(silent=True) or {}

        def work(cursor):
            teaching_id, day, start, end, room = _slot(body)
            current, rows = _targets(cursor, lesson_id, body.get("scope", "one"))
            shift = day - current["LessonDate"]
            dates = [row["LessonDate"] + shift for row in rows]
            _check_dates(dates, _year_bounds(cursor, teaching_id))
            for row, new_date in zip(rows, dates):
                cursor.execute(
                    """
                    UPDATE Timetable SET TeachingID = %s, LessonDate = %s, StartTime = %s,
                           EndTime = %s, Room = %s WHERE TimetableID = %s
                    """,
                    (teaching_id, new_date, start, end, room, row["TimetableID"]),
                )
            _check_clash(cursor, [row["TimetableID"] for row in rows])
            return json_ok(message=f"Updated {len(rows)} lesson(s).")

        return run(work)

    @app.route("/api/timetable/<int:lesson_id>", methods=["DELETE"])
    def api_delete_lesson(lesson_id):
        denied = require_role(["Admin"])
        if denied:
            return denied

        def work(cursor):
            _, rows = _targets(cursor, lesson_id, request.args.get("scope", "one"))
            cursor.executemany(
                "DELETE FROM Timetable WHERE TimetableID = %s",
                [(row["TimetableID"],) for row in rows],
            )
            return json_ok(message=f"Removed {len(rows)} lesson(s).")

        return run(work)
