/* ==========================================================================
   School Management System - Client JavaScript
   Beginner-readable Vanilla JS with fetch() and no full-page reloads.
   ========================================================================== */

let cachedAdminYears = [];
let cachedAdminUsers = [];
let cachedAdminSubjects = [];
let cachedAdminClasses = [];
let cachedAdminAllClasses = [];
let cachedAdminGuardianLinks = [];
let cachedAdminPlacements = [];
let cachedAdminTeachings = [];
let cachedAdminInvoices = [];
let cachedAdminPayments = [];
let cachedAdminSemesterGrades = [];
let cachedTeacherGradebook = null;
let cachedStudentAssessments = [];
let currentGradebookTotalWeight = 0;

// ============================================================================
// SHARED HELPER FUNCTIONS
// ============================================================================

function escapeHtml(value) {
    if (value === null || value === undefined) {
        return "";
    }
    let text = String(value);
    text = text.replace(/&/g, "&amp;");
    text = text.replace(/</g, "&lt;");
    text = text.replace(/>/g, "&gt;");
    text = text.replace(/"/g, "&quot;");
    text = text.replace(/'/g, "&#39;");
    return text;
}

function showToast(message, type) {
    const container = document.getElementById("toast-container");
    if (!container) {
        return;
    }

    const toast = document.createElement("div");
    let tone = "toast-info";
    if (type === "success") {
        tone = "toast-success";
    } else if (type === "error") {
        tone = "toast-error";
    }
    toast.className = "toast " + tone;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(function() {
        if (toast.parentNode) {
            toast.parentNode.removeChild(toast);
        }
    }, 3600);
}

async function apiRequest(url, method, bodyData) {
    const options = {
        method: method || "GET",
        headers: {
            "Content-Type": "application/json"
        }
    };

    if (bodyData !== undefined && bodyData !== null) {
        options.body = JSON.stringify(bodyData);
    }

    try {
        const response = await fetch(url, options);
        const result = await response.json();
        if (!response.ok || !result.success) {
            const errMsg = result.error || "Request failed.";
            showToast(errMsg, "error");
            return null;
        }
        if (result.message && method !== "GET") {
            showToast(result.message, "success");
        }
        return result;
    } catch (err) {
        showToast("Network error: could not reach server.", "error");
        return null;
    }
}

function renderBadge(text) {
    const label = String(text || "");
    let cls = "badge-gray";
    if (label === "Active" || label.indexOf("Active:") === 0 || label === "Paid" || label === "Present" || label === "Finalized" || label === "Core") {
        cls = "badge-green";
    } else if (label === "Late" || label === "Not paid in full" || label === "In Progress" || label === "Elective" || label === "Excused") {
        cls = "badge-amber";
    } else if (label === "Absent" || label === "Overdue" || label === "Inactive" || label === "Withdrawn" || label.indexOf("Withdrawn:") === 0) {
        cls = "badge-red";
    } else if (label === "Unpaid" || label === "Completed" || label.indexOf("Completed:") === 0 || label === "Transferred" || label.indexOf("Transferred:") === 0 || label === "Admin Adjusted") {
        cls = "badge-blue";
    }
    return '<span class="badge ' + cls + '">' + escapeHtml(label) + '</span>';
}

function setupSidebarTabs() {
    const buttons = document.querySelectorAll(".nav-btn");
    const panels = document.querySelectorAll(".tab-panel");

    for (let i = 0; i < buttons.length; i++) {
        buttons[i].addEventListener("click", function() {
            const targetId = this.getAttribute("data-target");

            for (let j = 0; j < buttons.length; j++) {
                buttons[j].classList.remove("active");
            }
            this.classList.add("active");

            for (let k = 0; k < panels.length; k++) {
                if (panels[k].id === targetId) {
                    panels[k].style.display = "block";
                    panels[k].classList.add("active");
                } else {
                    panels[k].style.display = "none";
                    panels[k].classList.remove("active");
                }
            }
        });
    }
}

function setupLogoutButton() {
    const logoutBtn = document.getElementById("logout-btn");
    if (!logoutBtn) {
        return;
    }
    logoutBtn.addEventListener("click", async function() {
        const res = await apiRequest("/api/logout", "POST", {});
        if (res && res.data && res.data.redirect) {
            window.location.href = res.data.redirect;
        }
    });
}

function todayDateString() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return year + "-" + month + "-" + day;
}

// ============================================================================
// LOGIN PAGE
// ============================================================================

function initLoginPage() {
    const loginForm = document.getElementById("login-form");
    if (loginForm) {
        loginForm.addEventListener("submit", async function(event) {
            event.preventDefault();
            const email = document.getElementById("login-email").value.trim();
            const password = document.getElementById("login-password").value;

            const res = await apiRequest("/api/login", "POST", {
                email: email,
                password: password
            });
            if (res && res.data && res.data.redirect) {
                window.location.href = res.data.redirect;
            }
        });
    }

    const demoButtons = document.querySelectorAll(".demo-login-btn");
    for (let i = 0; i < demoButtons.length; i++) {
        demoButtons[i].addEventListener("click", async function() {
            const demoRole = this.getAttribute("data-demo-role");
            const res = await apiRequest("/api/login", "POST", {
                demo_role: demoRole
            });
            if (res && res.data && res.data.redirect) {
                window.location.href = res.data.redirect;
            }
        });
    }
}

// ============================================================================
// ADMIN PORTAL LOADERS & ACTIONS
// ============================================================================

function isAdminActiveYearOnly() {
    const toggle = document.getElementById("admin-active-year-only");
    if (!toggle) {
        return false;
    }
    return toggle.checked;
}

function activeYearParam(hasExistingQuery) {
    if (!isAdminActiveYearOnly()) {
        return "";
    }
    return hasExistingQuery ? "&active_only=1" : "?active_only=1";
}

async function refreshAdminYearScopedData() {
    await loadAdminOverview();
    await loadClasses();
    await loadPlacements();
    await loadTeachings();
    await loadStudentSubjects();
    await loadTuition();
    await loadAdminSemesterGrades();
}

function renderAttendanceSheetRows(roster, tbody) {
    if (!tbody) {
        return;
    }
    let html = "";
    const statuses = ["Present", "Late", "Excused", "Absent"];
    for (let i = 0; i < roster.length; i++) {
        const s = roster[i];
        const currentStatus = s.DayStatus || "";
        html += "<tr>";
        html += "<td><code>" + escapeHtml(s.StudentID) + "</code></td>";
        html += "<td><strong>" + escapeHtml(s.StudentName) + "</strong></td>";
        html += "<td>";
        html += '<select class="att-status-select" data-placement-id="' + s.ClassPlacementID + '">';
        if (!s.DayStatus) {
            html += '<option value="">Not marked</option>';
        }
        for (let k = 0; k < statuses.length; k++) {
            const st = statuses[k];
            const selected = currentStatus === st ? " selected" : "";
            html += '<option value="' + st + '"' + selected + ">" + st + "</option>";
        }
        html += "</select>";
        html += "</td>";
        html += "<td><strong>" + s.AttendancePct + "%</strong> (" + (s.AttendedDays || 0) + "/" + (s.TotalDays || 0) + ")</td>";
        html += "<td>";
        if (s.AttendanceID) {
            html += '<button type="button" class="btn btn-danger btn-sm" data-action="delete-attendance" data-id="' + s.AttendanceID + '">Clear</button>';
        } else {
            html += '<span class="muted-text">Not marked</span>';
        }
        html += "</td>";
        html += "</tr>";
    }
    tbody.innerHTML = html || '<tr><td colspan="5" class="muted-text">No active students in this class.</td></tr>';
}

function renderLoggedAttendanceDates(loggedDates, selectedDate, rosterCount, loggedCount, statusEl, containerEl, actionName) {
    if (statusEl) {
        if (rosterCount === 0) {
            statusEl.innerHTML = '<span class="badge badge-gray">No Active Students</span>';
        } else if (loggedCount === 0) {
            statusEl.innerHTML = '<span class="badge badge-gray">Not Logged Yet</span>';
        } else if (loggedCount < rosterCount) {
            statusEl.innerHTML = '<span class="badge badge-amber">Partial (' + loggedCount + "/" + rosterCount + ")</span>";
        } else {
            statusEl.innerHTML = '<span class="badge badge-green">Logged (' + loggedCount + "/" + rosterCount + ")</span>";
        }
    }
    if (!containerEl) {
        return;
    }
    if (!loggedDates || loggedDates.length === 0) {
        containerEl.innerHTML = '<span class="muted-text">No attendance logged for this class yet.</span>';
        return;
    }
    let html = "";
    for (let i = 0; i < loggedDates.length; i++) {
        const d = loggedDates[i];
        const activeCls = d.DateAttended === selectedDate ? " active" : "";
        const tip =
            "Present: " + (d.PresentCount || 0) +
            " | Late: " + (d.LateCount || 0) +
            " | Excused: " + (d.ExcusedCount || 0) +
            " | Absent: " + (d.AbsentCount || 0);
        html += '<button type="button" class="date-pill-btn' + activeCls + '" data-action="' + escapeHtml(actionName) + '" data-date="' + escapeHtml(d.DateAttended) + '" title="' + escapeHtml(tip) + '">';
        html += escapeHtml(d.DateAttended) + " (" + (d.LoggedCount || 0) + ")";
        html += "</button>";
    }
    containerEl.innerHTML = html;
}

function prefillGradeEntry(gradebook, studentSelectId, assessSelectId, scoreInputId, feedbackInputId) {
    const stuEl = document.getElementById(studentSelectId);
    const assessEl = document.getElementById(assessSelectId);
    const scoreEl = document.getElementById(scoreInputId);
    const fbEl = document.getElementById(feedbackInputId);
    if (!gradebook || !stuEl || !assessEl || !scoreEl || !fbEl) {
        return;
    }
    const cpId = stuEl.value;
    const assessId = assessEl.value;
    const students = gradebook.students || [];
    for (let i = 0; i < students.length; i++) {
        if (String(students[i].ClassPlacementID) === String(cpId)) {
            const sub = students[i].grades ? students[i].grades[String(assessId)] : null;
            if (sub && sub.Score !== null && sub.Score !== undefined) {
                scoreEl.value = sub.Score;
                fbEl.value = sub.Feedback || "";
            } else {
                scoreEl.value = "";
                fbEl.value = "";
            }
            return;
        }
    }
}

async function loadAdminOverview() {
    const summaryRes = await apiRequest("/api/admin/summary" + activeYearParam(false), "GET");
    if (summaryRes && summaryRes.data) {
        const d = summaryRes.data;
        document.getElementById("admin-stat-year").textContent = d.active_year_name || "None";
        document.getElementById("admin-stat-placed").textContent = d.placed_students !== undefined ? d.placed_students : 0;
        document.getElementById("admin-stat-unplaced").textContent = d.unplaced_students !== undefined ? d.unplaced_students : 0;
        document.getElementById("admin-stat-teachers").textContent = d.active_teachers;
        document.getElementById("admin-stat-classes").textContent = d.active_classes;
        document.getElementById("admin-stat-invoices").textContent = d.open_invoices;
        document.getElementById("admin-stat-attendance").textContent = d.attendance_rate + "%";

        const badgesEl = document.getElementById("admin-placement-status-badges");
        if (badgesEl && d.placement_counts) {
            const pc = d.placement_counts;
            badgesEl.innerHTML =
                renderBadge("Active: " + (pc.Active || 0)) +
                " " +
                renderBadge("Transferred: " + (pc.Transferred || 0)) +
                " " +
                renderBadge("Completed: " + (pc.Completed || 0)) +
                " " +
                renderBadge("Withdrawn: " + (pc.Withdrawn || 0));
        }

        const unplacedBody = document.getElementById("admin-unplaced-students-body");
        if (unplacedBody) {
            const unplaced = d.unplaced_students_list || [];
            let uHtml = "";
            for (let i = 0; i < unplaced.length; i++) {
                const s = unplaced[i];
                uHtml += "<tr>";
                uHtml += "<td><code>" + escapeHtml(s.StudentNumber) + "</code></td>";
                uHtml += "<td><strong>" + escapeHtml(s.StudentName) + "</strong></td>";
                uHtml += "<td>" + escapeHtml(s.Email) + "</td>";
                uHtml += "</tr>";
            }
            unplacedBody.innerHTML = uHtml || '<tr><td colspan="3" class="muted-text">All active students are placed in the active academic year.</td></tr>';
        }
    }

    const attRes = await apiRequest("/api/admin/attendance-summary" + activeYearParam(false), "GET");
    const tbody = document.getElementById("admin-attendance-summary-body");
    if (attRes && tbody) {
        const rows = attRes.data || [];
        let html = "";
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            const otherTotal = (r.TransferredCount || 0) + (r.CompletedCount || 0) + (r.WithdrawnCount || 0);
            let otherText = "0";
            if (otherTotal > 0) {
                otherText =
                    "Tr: " + (r.TransferredCount || 0) +
                    " | Comp: " + (r.CompletedCount || 0) +
                    " | Wd: " + (r.WithdrawnCount || 0);
            }
            html += "<tr>";
            html += "<td>" + escapeHtml(r.YearName) + "</td>";
            html += "<td><strong>" + escapeHtml(r.ClassName) + "</strong></td>";
            html += "<td>Grade " + escapeHtml(r.GradeLevel) + "</td>";
            html += "<td>" + escapeHtml(r.HomeroomTeacherName || "-") + "</td>";
            html += "<td><strong>" + (r.ActivePlacedCount || 0) + "</strong></td>";
            html += '<td class="muted-text">' + escapeHtml(otherText) + "</td>";
            html += "<td>" + (r.PresentCount || 0) + "</td>";
            html += "<td>" + (r.LateCount || 0) + "</td>";
            html += "<td>" + (r.ExcusedCount || 0) + "</td>";
            html += "<td>" + (r.AbsentCount || 0) + "</td>";
            html += "<td><strong>" + r.AttendancePct + "%</strong></td>";
            html += "</tr>";
        }
        if (!html) {
            html = '<tr><td colspan="11" class="muted-text">No classes found for the selected filter.</td></tr>';
        }
        tbody.innerHTML = html;
    }
}

async function loadAcademicYears() {
    const res = await apiRequest("/api/academic-years", "GET");
    if (!res) {
        return;
    }
    const years = res.data || [];
    cachedAdminYears = years;
    const tbody = document.getElementById("academic-years-body");
    const classYearSelect = document.getElementById("class-year-select");
    const editClassYearSelect = document.getElementById("edit-class-year-select");

    let html = "";
    let selectHtml = "";
    for (let i = 0; i < years.length; i++) {
        const y = years[i];
        const statusLabel = y.IsActive ? "Active" : "Inactive";
        html += "<tr>";
        html += "<td>" + escapeHtml(y.AcademicYearID) + "</td>";
        html += "<td><strong>" + escapeHtml(y.YearName) + "</strong></td>";
        html += "<td>" + escapeHtml(y.DateStart) + " to " + escapeHtml(y.DateEnd) + "</td>";
        html += "<td>" + renderBadge(statusLabel) + "</td>";
        html += '<td class="inline-controls">';
        html += '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-year" data-id="' + escapeHtml(y.AcademicYearID) + '">Edit</button>';
        html += '<button type="button" class="btn btn-warning btn-sm" data-action="toggle-year" data-id="' + escapeHtml(y.AcademicYearID) + '">Toggle Active</button>';
        html += '<button type="button" class="btn btn-danger btn-sm" data-action="delete-year" data-id="' + escapeHtml(y.AcademicYearID) + '">Remove</button>';
        html += "</td>";
        html += "</tr>";

        const selectedAttr = y.IsActive ? " selected" : "";
        selectHtml += '<option value="' + escapeHtml(y.AcademicYearID) + '"' + selectedAttr + ">" + escapeHtml(y.YearName) + " (" + escapeHtml(y.AcademicYearID) + ")</option>";
    }
    if (tbody) {
        tbody.innerHTML = html || '<tr><td colspan="5" class="muted-text">No academic years found.</td></tr>';
    }
    if (classYearSelect) {
        classYearSelect.innerHTML = selectHtml;
    }
    if (editClassYearSelect) {
        editClassYearSelect.innerHTML = selectHtml;
    }
}

async function loadSubjects() {
    const res = await apiRequest("/api/subjects", "GET");
    if (!res) {
        return;
    }
    const subjects = res.data || [];
    cachedAdminSubjects = subjects;
    const tbody = document.getElementById("subjects-body");
    const teachingSubjSelect = document.getElementById("teaching-subject-select");
    const editTeachingSubjSelect = document.getElementById("edit-teaching-subject-select");

    let html = "";
    let optHtml = "";
    for (let i = 0; i < subjects.length; i++) {
        const s = subjects[i];
        const typeLabel = s.IsCore ? "Core" : "Elective";
        html += "<tr>";
        html += "<td><strong>" + escapeHtml(s.SubjectID) + "</strong></td>";
        html += "<td>" + escapeHtml(s.SubjectName) + "</td>";
        html += "<td>" + renderBadge(typeLabel) + "</td>";
        html += '<td class="inline-controls">';
        html += '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-subject" data-id="' + escapeHtml(s.SubjectID) + '">Edit</button>';
        html += '<button type="button" class="btn btn-danger btn-sm" data-action="delete-subject" data-id="' + escapeHtml(s.SubjectID) + '">Remove</button>';
        html += "</td>";
        html += "</tr>";

        optHtml += '<option value="' + escapeHtml(s.SubjectID) + '">' + escapeHtml(s.SubjectName) + " (" + typeLabel + ")</option>";
    }
    if (tbody) {
        tbody.innerHTML = html || '<tr><td colspan="4" class="muted-text">No subjects found.</td></tr>';
    }
    if (teachingSubjSelect) {
        teachingSubjSelect.innerHTML = optHtml;
    }
    if (editTeachingSubjSelect) {
        editTeachingSubjSelect.innerHTML = optHtml;
    }
}

async function loadClasses() {
    const res = await apiRequest("/api/classes" + activeYearParam(false), "GET");
    if (!res) {
        return;
    }
    const classes = res.data || [];
    cachedAdminClasses = classes;

    let allClasses = classes;
    if (isAdminActiveYearOnly()) {
        const allRes = await apiRequest("/api/classes", "GET");
        if (allRes && allRes.data) {
            allClasses = allRes.data;
        }
    }
    cachedAdminAllClasses = allClasses;

    const tbody = document.getElementById("classes-body");
    const placementClassSelect = document.getElementById("placement-class-select");
    const editPlacementClassSelect = document.getElementById("edit-placement-class-select");
    const teachingClassSelect = document.getElementById("teaching-class-select");
    const editTeachingClassSelect = document.getElementById("edit-teaching-class-select");
    const bulkCoreClassSelect = document.getElementById("bulk-core-class-select");
    const promoSourceSelect = document.getElementById("promo-source-class");
    const promoTargetSelect = document.getElementById("promo-target-class");
    const adminAttClassSelect = document.getElementById("admin-att-class-select");

    let html = "";
    let classOptions = "";
    for (let i = 0; i < classes.length; i++) {
        const c = classes[i];
        html += "<tr>";
        html += "<td>" + c.ClassID + "</td>";
        html += "<td>" + escapeHtml(c.YearName) + "</td>";
        html += "<td><strong>" + escapeHtml(c.ClassName) + "</strong></td>";
        html += "<td>Grade " + escapeHtml(c.GradeLevel) + "</td>";
        html += "<td>" + escapeHtml(c.HomeroomTeacherName) + "</td>";
        html += "<td>" + c.ActiveStudentCount + "</td>";
        html += '<td class="inline-controls">';
        html += '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-class" data-id="' + c.ClassID + '">Edit</button>';
        html += '<button type="button" class="btn btn-danger btn-sm" data-action="delete-class" data-id="' + c.ClassID + '">Remove</button>';
        html += "</td>";
        html += "</tr>";

        classOptions += '<option value="' + c.ClassID + '">' + escapeHtml(c.ClassName) + " (" + escapeHtml(c.YearName) + " - Gr " + escapeHtml(c.GradeLevel) + ")</option>";
    }

    let allClassOptions = "";
    for (let i = 0; i < allClasses.length; i++) {
        const ac = allClasses[i];
        allClassOptions += '<option value="' + ac.ClassID + '">' + escapeHtml(ac.ClassName) + " (" + escapeHtml(ac.YearName) + " - Gr " + escapeHtml(ac.GradeLevel) + ")</option>";
    }

    if (tbody) {
        tbody.innerHTML = html || '<tr><td colspan="7" class="muted-text">No classes found for the selected filter.</td></tr>';
    }
    if (placementClassSelect) {
        placementClassSelect.innerHTML = classOptions;
    }
    if (editPlacementClassSelect) {
        editPlacementClassSelect.innerHTML = allClassOptions;
    }
    if (teachingClassSelect) {
        teachingClassSelect.innerHTML = classOptions;
    }
    if (editTeachingClassSelect) {
        editTeachingClassSelect.innerHTML = allClassOptions;
    }
    if (bulkCoreClassSelect) {
        bulkCoreClassSelect.innerHTML = classOptions;
    }
    if (promoSourceSelect) {
        promoSourceSelect.innerHTML = classOptions;
    }
    if (promoTargetSelect) {
        promoTargetSelect.innerHTML = allClassOptions;
    }
    if (adminAttClassSelect) {
        adminAttClassSelect.innerHTML = classOptions;
    }

    loadPromoSourceStudents();
    loadAdminAttendance();
}

async function loadUsers() {
    const filterEl = document.getElementById("user-role-filter");
    const roleFilter = filterEl ? filterEl.value : "";
    const allRes = await apiRequest("/api/users", "GET");
    if (!allRes) {
        return;
    }
    const allUsers = allRes.data || [];
    cachedAdminUsers = allUsers;

    // Populate role-specific dropdowns across Admin tabs
    let teacherOpts = "";
    let allTeacherOpts = "";
    let studentOpts = "";
    let guardianOpts = "";
    let allGuardianOpts = "";
    for (let i = 0; i < allUsers.length; i++) {
        const u = allUsers[i];
        const fullName = u.FirstName + " " + u.LastName;
        const inactiveTag = u.IsActive ? "" : " (Inactive)";
        if (u.Role === "Teacher") {
            allTeacherOpts += '<option value="' + escapeHtml(u.RoleNumber) + '">' + escapeHtml(fullName) + " (" + escapeHtml(u.RoleNumber) + ")" + inactiveTag + "</option>";
            if (u.IsActive) {
                teacherOpts += '<option value="' + escapeHtml(u.RoleNumber) + '">' + escapeHtml(fullName) + " (" + escapeHtml(u.RoleNumber) + ")</option>";
            }
        } else if (u.Role === "Student" && u.IsActive) {
            studentOpts += '<option value="' + escapeHtml(u.RoleNumber) + '">' + escapeHtml(fullName) + " (" + escapeHtml(u.RoleNumber) + ")</option>";
        } else if (u.Role === "Guardian") {
            allGuardianOpts += '<option value="' + escapeHtml(u.RoleNumber) + '">' + escapeHtml(fullName) + " (" + escapeHtml(u.RoleNumber) + ")" + inactiveTag + "</option>";
            if (u.IsActive) {
                guardianOpts += '<option value="' + escapeHtml(u.RoleNumber) + '">' + escapeHtml(fullName) + " (" + escapeHtml(u.RoleNumber) + ")</option>";
            }
        }
    }

    const homeroomSelect = document.getElementById("class-homeroom-select");
    const editHomeroomSelect = document.getElementById("edit-class-homeroom-select");
    const teachingTeacherSelect = document.getElementById("teaching-teacher-select");
    const editTeachingTeacherSelect = document.getElementById("edit-teaching-teacher-select");
    const linkStudentSelect = document.getElementById("link-student-select");
    const linkGuardianSelect = document.getElementById("link-guardian-select");
    const placementStudentSelect = document.getElementById("placement-student-select");
    const paymentGuardianSelect = document.getElementById("payment-guardian-select");
    const editPaymentGuardianSelect = document.getElementById("edit-payment-guardian-select");

    if (homeroomSelect) {
        homeroomSelect.innerHTML = teacherOpts;
    }
    if (editHomeroomSelect) {
        editHomeroomSelect.innerHTML = allTeacherOpts;
    }
    if (teachingTeacherSelect) {
        teachingTeacherSelect.innerHTML = teacherOpts;
    }
    if (editTeachingTeacherSelect) {
        editTeachingTeacherSelect.innerHTML = allTeacherOpts;
    }
    if (linkStudentSelect) {
        linkStudentSelect.innerHTML = studentOpts;
    }
    if (linkGuardianSelect) {
        linkGuardianSelect.innerHTML = guardianOpts;
    }
    if (placementStudentSelect) {
        placementStudentSelect.innerHTML = studentOpts;
    }
    if (paymentGuardianSelect) {
        paymentGuardianSelect.innerHTML = guardianOpts;
    }
    if (editPaymentGuardianSelect) {
        editPaymentGuardianSelect.innerHTML = allGuardianOpts;
    }

    // Render filtered users table
    const tbody = document.getElementById("users-body");
    if (tbody) {
        let html = "";
        for (let i = 0; i < allUsers.length; i++) {
            const u = allUsers[i];
            if (roleFilter && u.Role !== roleFilter) {
                continue;
            }
            const statusLabel = u.IsActive ? "Active" : "Inactive";
            html += "<tr>";
            html += "<td><code>" + escapeHtml(u.RoleNumber) + "</code></td>";
            html += "<td><strong>" + escapeHtml(u.FirstName + " " + u.LastName) + "</strong></td>";
            html += "<td>" + escapeHtml(u.Role) + "</td>";
            html += "<td>" + escapeHtml(u.Gender) + "</td>";
            html += "<td>" + escapeHtml(u.Email) + "</td>";
            html += "<td>" + renderBadge(statusLabel) + "</td>";
            html += '<td class="inline-controls">';
            html += '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-user" data-id="' + u.UserID + '">Edit</button>';
            html += '<button type="button" class="btn btn-warning btn-sm" data-action="toggle-user" data-id="' + u.UserID + '">Toggle Active</button>';
            html += "</td>";
            html += "</tr>";
        }
        tbody.innerHTML = html || '<tr><td colspan="7" class="muted-text">No matching users found.</td></tr>';
    }
}

async function loadGuardiansLinks() {
    const res = await apiRequest("/api/student-guardians", "GET");
    const tbody = document.getElementById("guardian-links-body");
    if (!res || !tbody) {
        return;
    }
    const links = res.data || [];
    cachedAdminGuardianLinks = links;
    let html = "";
    for (let i = 0; i < links.length; i++) {
        const l = links[i];
        html += "<tr>";
        html += "<td>" + escapeHtml(l.StudentName) + " (" + escapeHtml(l.StudentNumber) + ")</td>";
        html += "<td>" + escapeHtml(l.GuardianName) + " (" + escapeHtml(l.GuardianNumber) + ")</td>";
        html += "<td>" + escapeHtml(l.RelationshipType || "-") + "</td>";
        html += "<td>" + (l.IsPrimary ? "Yes" : "No") + "</td>";
        html += '<td class="inline-controls">';
        html += '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-guardian-link" data-student="' + escapeHtml(l.StudentNumber) + '" data-guardian="' + escapeHtml(l.GuardianNumber) + '">Edit</button>';
        html += '<button type="button" class="btn btn-danger btn-sm" data-action="unlink-guardian" data-student="' + escapeHtml(l.StudentNumber) + '" data-guardian="' + escapeHtml(l.GuardianNumber) + '">Unlink</button>';
        html += "</td>";
        html += "</tr>";
    }
    tbody.innerHTML = html || '<tr><td colspan="5" class="muted-text">No guardian links found.</td></tr>';
}

async function loadPlacements() {
    const res = await apiRequest("/api/placements" + activeYearParam(false), "GET");
    if (!res) {
        return;
    }
    const rows = res.data || [];
    cachedAdminPlacements = rows;

    const tbody = document.getElementById("placements-body");
    const enrollPlacementSelect = document.getElementById("enroll-placement-select");
    const tuitionPlacementSelect = document.getElementById("tuition-placement-select");

    let html = "";
    let activeOptions = "";
    for (let i = 0; i < rows.length; i++) {
        const p = rows[i];
        html += "<tr>";
        html += "<td>" + p.ClassPlacementID + "</td>";
        html += "<td><strong>" + escapeHtml(p.StudentName) + "</strong> (" + escapeHtml(p.StudentID) + ")</td>";
        html += "<td>" + escapeHtml(p.YearName) + "</td>";
        html += "<td>" + escapeHtml(p.ClassName) + "</td>";
        html += "<td>" + renderBadge(p.Status) + "</td>";
        html += "<td>" + escapeHtml(p.DateAssigned) + "</td>";
        html += '<td class="inline-controls">';
        html += '<a href="/report-card/' + encodeURIComponent(p.StudentID) + '?semester=S1" class="btn btn-secondary btn-sm">Report Card</a>';
        html += '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-placement" data-id="' + p.ClassPlacementID + '">Edit</button>';
        html += '<button type="button" class="btn btn-danger btn-sm" data-action="delete-placement" data-id="' + p.ClassPlacementID + '">Remove</button>';
        html += "</td>";
        html += "</tr>";

        if (p.Status === "Active") {
            activeOptions += '<option value="' + p.ClassPlacementID + '">' + escapeHtml(p.StudentName) + " &mdash; " + escapeHtml(p.ClassName) + " (" + escapeHtml(p.YearName) + ")</option>";
        }
    }

    if (tbody) {
        tbody.innerHTML = html || '<tr><td colspan="7" class="muted-text">No placements found.</td></tr>';
    }
    if (enrollPlacementSelect) {
        enrollPlacementSelect.innerHTML = activeOptions;
    }
    if (tuitionPlacementSelect) {
        tuitionPlacementSelect.innerHTML = activeOptions;
    }
}

async function loadTeachings() {
    const res = await apiRequest("/api/teachings" + activeYearParam(false), "GET");
    if (!res) {
        return;
    }
    const rows = res.data || [];
    cachedAdminTeachings = rows;

    const tbody = document.getElementById("teachings-body");
    const enrollTeachingSelect = document.getElementById("enroll-teaching-select");

    let html = "";
    let optHtml = "";
    for (let i = 0; i < rows.length; i++) {
        const t = rows[i];
        const typeLabel = t.IsCore ? "Core" : "Elective";
        html += "<tr>";
        html += "<td>" + escapeHtml(t.YearName) + "</td>";
        html += "<td>" + escapeHtml(t.ClassName) + "</td>";
        html += "<td><strong>" + escapeHtml(t.SubjectName) + "</strong> (" + escapeHtml(t.SubjectID) + ")</td>";
        html += "<td>" + renderBadge(typeLabel) + "</td>";
        html += "<td>" + escapeHtml(t.TeacherName) + "</td>";
        html += '<td class="inline-controls">';
        html += '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-teaching" data-id="' + t.TeachingID + '">Edit</button>';
        html += '<button type="button" class="btn btn-danger btn-sm" data-action="delete-teaching" data-id="' + t.TeachingID + '">Remove</button>';
        html += "</td>";
        html += "</tr>";

        optHtml += '<option value="' + t.TeachingID + '">' + escapeHtml(t.ClassName) + " &mdash; " + escapeHtml(t.SubjectName) + " (" + escapeHtml(t.TeacherName) + ")</option>";
    }

    if (tbody) {
        tbody.innerHTML = html || '<tr><td colspan="6" class="muted-text">No teaching assignments found.</td></tr>';
    }
    if (enrollTeachingSelect) {
        enrollTeachingSelect.innerHTML = optHtml;
    }
}

async function loadStudentSubjects() {
    const res = await apiRequest("/api/student-subjects" + activeYearParam(false), "GET");
    const tbody = document.getElementById("student-subjects-body");
    if (!res || !tbody) {
        return;
    }
    const rows = res.data || [];
    let html = "";
    for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const typeLabel = r.IsCore ? "Core" : "Elective";
        html += "<tr>";
        html += "<td><strong>" + escapeHtml(r.StudentName) + "</strong> (" + escapeHtml(r.StudentID) + ")</td>";
        html += "<td>" + escapeHtml(r.ClassName) + "</td>";
        html += "<td>" + escapeHtml(r.SubjectName) + "</td>";
        html += "<td>" + renderBadge(typeLabel) + "</td>";
        html += "<td>" + escapeHtml(r.TeacherName) + "</td>";
        html += '<td><button type="button" class="btn btn-danger btn-sm" data-action="delete-student-subject" data-id="' + r.StudentSubjectID + '">Drop</button></td>';
        html += "</tr>";
    }
    tbody.innerHTML = html || '<tr><td colspan="6" class="muted-text">No subject enrollments found.</td></tr>';
}

async function loadPromoSourceStudents() {
    const sourceSelect = document.getElementById("promo-source-class");
    const container = document.getElementById("promo-students-container");
    if (!sourceSelect || !container || !sourceSelect.value) {
        return;
    }
    const res = await apiRequest("/api/placements?status=Active&class_id=" + encodeURIComponent(sourceSelect.value), "GET");
    if (!res) {
        return;
    }
    const students = res.data || [];
    if (students.length === 0) {
        container.innerHTML = '<p class="muted-text">No Active students in the selected source class.</p>';
        return;
    }
    let html = "";
    for (let i = 0; i < students.length; i++) {
        const s = students[i];
        html += '<label class="checkbox-row">';
        html += '<input type="checkbox" class="promo-student-checkbox" value="' + escapeHtml(s.StudentID) + '" checked>';
        html += "<span><strong>" + escapeHtml(s.StudentName) + "</strong> (" + escapeHtml(s.StudentID) + ")</span>";
        html += "</label>";
    }
    container.innerHTML = html;
}

async function loadTuition() {
    const res = await apiRequest("/api/tuition" + activeYearParam(false), "GET");
    if (!res || !res.data) {
        return;
    }
    const invoices = res.data.invoices || [];
    const payments = res.data.payments || [];
    cachedAdminInvoices = invoices;
    cachedAdminPayments = payments;

    const invBody = document.getElementById("admin-tuition-body");
    const payBody = document.getElementById("admin-payments-body");
    const payTuitionSelect = document.getElementById("payment-tuition-select");

    let invHtml = "";
    let invOptions = "";
    for (let i = 0; i < invoices.length; i++) {
        const inv = invoices[i];
        invHtml += "<tr>";
        invHtml += "<td>#" + inv.TuitionID + "</td>";
        invHtml += "<td><strong>" + escapeHtml(inv.StudentName) + "</strong> (" + escapeHtml(inv.StudentID) + ")</td>";
        invHtml += "<td>" + escapeHtml(inv.ClassName) + "</td>";
        invHtml += "<td>" + escapeHtml(inv.BillingPeriod) + "</td>";
        invHtml += "<td>$" + Number(inv.AmountDue).toFixed(2) + "</td>";
        invHtml += "<td>$" + Number(inv.TotalPaid).toFixed(2) + "</td>";
        invHtml += "<td><strong>$" + Number(inv.RemainingBalance).toFixed(2) + "</strong></td>";
        invHtml += "<td>" + escapeHtml(inv.DateDue) + "</td>";
        invHtml += "<td>" + renderBadge(inv.Status) + "</td>";
        invHtml += '<td class="inline-controls">';
        invHtml += '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-tuition" data-id="' + inv.TuitionID + '">Edit</button>';
        invHtml += '<button type="button" class="btn btn-danger btn-sm" data-action="delete-tuition" data-id="' + inv.TuitionID + '">Remove</button>';
        invHtml += "</td>";
        invHtml += "</tr>";

        if (inv.Status !== "Paid") {
            invOptions += '<option value="' + inv.TuitionID + '">#' + inv.TuitionID + " - " + escapeHtml(inv.StudentName) + " (" + escapeHtml(inv.BillingPeriod) + " | Bal: $" + Number(inv.RemainingBalance).toFixed(2) + ")</option>";
        }
    }

    if (invBody) {
        invBody.innerHTML = invHtml || '<tr><td colspan="10" class="muted-text">No tuition invoices found.</td></tr>';
    }
    if (payTuitionSelect) {
        payTuitionSelect.innerHTML = invOptions || '<option value="">All invoices are paid</option>';
    }

    let payHtml = "";
    for (let i = 0; i < payments.length; i++) {
        const p = payments[i];
        payHtml += "<tr>";
        payHtml += "<td>" + escapeHtml(p.DatePaid) + "</td>";
        payHtml += "<td>" + escapeHtml(p.StudentName) + "</td>";
        payHtml += "<td>" + escapeHtml(p.BillingPeriod) + "</td>";
        payHtml += "<td>" + escapeHtml(p.GuardianName) + "</td>";
        payHtml += "<td>" + escapeHtml(p.Method || "-") + "</td>";
        payHtml += "<td><strong>$" + Number(p.AmountPaid).toFixed(2) + "</strong></td>";
        payHtml += '<td class="inline-controls">';
        payHtml += '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-payment" data-id="' + p.PaymentID + '">Edit</button>';
        payHtml += '<button type="button" class="btn btn-danger btn-sm" data-action="delete-payment" data-id="' + p.PaymentID + '">Delete</button>';
        payHtml += "</td>";
        payHtml += "</tr>";
    }
    if (payBody) {
        payBody.innerHTML = payHtml || '<tr><td colspan="7" class="muted-text">No payments recorded yet.</td></tr>';
    }
}

async function loadAdminSemesterGrades() {
    const res = await apiRequest("/api/admin/semester-grades" + activeYearParam(false), "GET");
    const tbody = document.getElementById("admin-semester-grades-body");
    if (!res || !tbody) {
        return;
    }
    const rows = res.data || [];
    cachedAdminSemesterGrades = rows;
    let html = "";
    for (let i = 0; i < rows.length; i++) {
        const sg = rows[i];
        const statusBadge = sg.IsFinalized ? renderBadge("Finalized") : renderBadge("In Progress");
        const overrideBadge = sg.OverriddenByAdmin ? " " + renderBadge("Admin Adjusted") : "";
        html += "<tr>";
        html += "<td><strong>" + escapeHtml(sg.StudentName) + "</strong></td>";
        html += "<td>" + escapeHtml(sg.ClassName) + "</td>";
        html += "<td>" + escapeHtml(sg.SubjectName) + "</td>";
        html += "<td>" + escapeHtml(sg.Semester) + "</td>";
        html += "<td><strong>" + Number(sg.FinalScore).toFixed(2) + "%</strong></td>";
        html += "<td>" + statusBadge + overrideBadge + "</td>";
        html += '<td class="inline-controls">';
        html += '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-semester-grade" data-id="' + sg.SemesterGradeID + '">Edit</button>';
        if (sg.IsFinalized) {
            html += '<button type="button" class="btn btn-warning btn-sm" data-action="unlock-semester-grade" data-id="' + sg.SemesterGradeID + '">Unlock</button>';
        }
        html += '<button type="button" class="btn btn-danger btn-sm" data-action="delete-semester-grade" data-id="' + sg.SemesterGradeID + '">Delete</button>';
        html += "</td>";
        html += "</tr>";
    }
    tbody.innerHTML = html || '<tr><td colspan="7" class="muted-text">No semester grades found.</td></tr>';
}

async function loadAdminAttendance() {
    const classSelect = document.getElementById("admin-att-class-select");
    const dateInput = document.getElementById("admin-att-date-input");
    const tbody = document.getElementById("admin-attendance-body");
    const statusEl = document.getElementById("admin-att-date-status");
    const datesEl = document.getElementById("admin-att-logged-dates");
    if (!classSelect || !dateInput || !tbody) {
        return;
    }
    if (!classSelect.value) {
        tbody.innerHTML = '<tr><td colspan="5" class="muted-text">No classes available for the selected filter.</td></tr>';
        renderLoggedAttendanceDates([], dateInput.value, 0, 0, statusEl, datesEl, "admin-pick-att-date");
        return;
    }
    const url = "/api/attendance?class_id=" + encodeURIComponent(classSelect.value) + "&date=" + encodeURIComponent(dateInput.value);
    const res = await apiRequest(url, "GET");
    if (!res || !res.data) {
        return;
    }
    const roster = res.data.roster || [];
    renderAttendanceSheetRows(roster, tbody);
    renderLoggedAttendanceDates(
        res.data.logged_dates || [],
        res.data.date || dateInput.value,
        roster.length,
        res.data.selected_date_logged_count || 0,
        statusEl,
        datesEl,
        "admin-pick-att-date"
    );
}

function initAdminDashboard() {
    initTimetable();
    const placementDateEl = document.getElementById("placement-date");
    const paymentDateEl = document.getElementById("payment-date");
    const adminAttDateEl = document.getElementById("admin-att-date-input");
    if (placementDateEl) {
        placementDateEl.value = todayDateString();
    }
    if (paymentDateEl) {
        paymentDateEl.value = todayDateString();
    }
    if (adminAttDateEl) {
        adminAttDateEl.value = todayDateString();
    }

    // Toggle: Active Year Only
    const adminActiveYearToggle = document.getElementById("admin-active-year-only");
    if (adminActiveYearToggle) {
        adminActiveYearToggle.addEventListener("change", async function() {
            await refreshAdminYearScopedData();
            showToast(
                adminActiveYearToggle.checked ? "Showing active academic year only." : "Showing all academic years.",
                "info"
            );
        });
    }

    // Load initial data
    loadAdminOverview();
    loadAcademicYears();
    loadSubjects();
    loadUsers();
    loadClasses();
    loadGuardiansLinks();
    loadPlacements();
    loadTeachings();
    loadStudentSubjects();
    loadTuition();
    loadAdminSemesterGrades();

    // Form: Academic Year
    const ayForm = document.getElementById("academic-year-form");
    ayForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const res = await apiRequest("/api/academic-years", "POST", {
            academic_year_id: document.getElementById("ay-id").value.trim(),
            year_name: document.getElementById("ay-name").value.trim(),
            date_start: document.getElementById("ay-start").value,
            date_end: document.getElementById("ay-end").value,
            is_active: document.getElementById("ay-active").checked
        });
        if (res) {
            ayForm.reset();
            await loadAcademicYears();
            await refreshAdminYearScopedData();
        }
    });

    // Form: Edit Academic Year
    const editAyForm = document.getElementById("edit-academic-year-form");
    if (editAyForm) {
        editAyForm.addEventListener("submit", async function(event) {
            event.preventDefault();
            const yearId = document.getElementById("edit-ay-id").value.trim();
            if (!yearId) {
                showToast("Please click Edit on an academic year row first.", "error");
                return;
            }
            const res = await apiRequest("/api/academic-years/" + encodeURIComponent(yearId), "PUT", {
                year_name: document.getElementById("edit-ay-name").value.trim(),
                date_start: document.getElementById("edit-ay-start").value,
                date_end: document.getElementById("edit-ay-end").value,
                is_active: document.getElementById("edit-ay-active").checked
            });
            if (res) {
                editAyForm.reset();
                document.getElementById("edit-ay-id").value = "";
                document.getElementById("edit-ay-hint").textContent = "Click \"Edit\" on an academic year below to update or \"Remove\" to delete it.";
                await loadAcademicYears();
                await refreshAdminYearScopedData();
            }
        });
    }
    const cancelEditAyBtn = document.getElementById("cancel-edit-ay-btn");
    if (cancelEditAyBtn && editAyForm) {
        cancelEditAyBtn.addEventListener("click", function() {
            editAyForm.reset();
            document.getElementById("edit-ay-id").value = "";
            document.getElementById("edit-ay-hint").textContent = "Click \"Edit\" on an academic year below to update or \"Remove\" to delete it.";
        });
    }

    // Form: Subject
    const subjectForm = document.getElementById("subject-form");
    subjectForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const res = await apiRequest("/api/subjects", "POST", {
            subject_id: document.getElementById("subj-id").value.trim(),
            subject_name: document.getElementById("subj-name").value.trim(),
            is_core: document.getElementById("subj-core").checked
        });
        if (res) {
            subjectForm.reset();
            document.getElementById("subj-core").checked = true;
            await loadSubjects();
        }
    });

    // Form: Edit Subject
    const editSubjectForm = document.getElementById("edit-subject-form");
    editSubjectForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const subjectId = document.getElementById("edit-subject-id").value.trim();
        if (!subjectId) {
            showToast("Please click Edit on a subject row first.", "error");
            return;
        }
        const res = await apiRequest("/api/subjects/" + encodeURIComponent(subjectId), "PUT", {
            subject_name: document.getElementById("edit-subject-name").value.trim(),
            is_core: document.getElementById("edit-subject-core").checked
        });
        if (res) {
            editSubjectForm.reset();
            document.getElementById("edit-subject-id").value = "";
            document.getElementById("edit-subject-core").checked = true;
            document.getElementById("edit-subject-hint").textContent = "Click \"Edit\" on a subject below to update or \"Remove\" to delete it.";
            await loadSubjects();
            await loadTeachings();
            await loadStudentSubjects();
        }
    });

    const cancelEditSubjectBtn = document.getElementById("cancel-edit-subject-btn");
    if (cancelEditSubjectBtn) {
        cancelEditSubjectBtn.addEventListener("click", function() {
            editSubjectForm.reset();
            document.getElementById("edit-subject-id").value = "";
            document.getElementById("edit-subject-core").checked = true;
            document.getElementById("edit-subject-hint").textContent = "Click \"Edit\" on a subject below to update or \"Remove\" to delete it.";
        });
    }

    // Form: Class
    const classForm = document.getElementById("class-form");
    classForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const res = await apiRequest("/api/classes", "POST", {
            academic_year_id: document.getElementById("class-year-select").value,
            class_name: document.getElementById("class-name-input").value.trim(),
            grade_level: document.getElementById("class-grade-select").value,
            homeroom_teacher: document.getElementById("class-homeroom-select").value
        });
        if (res) {
            classForm.reset();
            await loadClasses();
            await loadAdminOverview();
        }
    });

    // Form: Edit Class
    const editClassForm = document.getElementById("edit-class-form");
    if (editClassForm) {
        editClassForm.addEventListener("submit", async function(event) {
            event.preventDefault();
            const classId = document.getElementById("edit-class-id").value.trim();
            if (!classId) {
                showToast("Please click Edit on a class row first.", "error");
                return;
            }
            const res = await apiRequest("/api/classes/" + encodeURIComponent(classId), "PUT", {
                academic_year_id: document.getElementById("edit-class-year-select").value,
                class_name: document.getElementById("edit-class-name").value.trim(),
                grade_level: document.getElementById("edit-class-grade-select").value,
                homeroom_teacher: document.getElementById("edit-class-homeroom-select").value
            });
            if (res) {
                editClassForm.reset();
                document.getElementById("edit-class-id").value = "";
                document.getElementById("edit-class-hint").textContent = "Click \"Edit\" on a class below to update or \"Remove\" to delete it.";
                await refreshAdminYearScopedData();
            }
        });
    }
    const cancelEditClassBtn = document.getElementById("cancel-edit-class-btn");
    if (cancelEditClassBtn && editClassForm) {
        cancelEditClassBtn.addEventListener("click", function() {
            editClassForm.reset();
            document.getElementById("edit-class-id").value = "";
            document.getElementById("edit-class-hint").textContent = "Click \"Edit\" on a class below to update or \"Remove\" to delete it.";
        });
    }

    // Form: Create User
    const createUserForm = document.getElementById("create-user-form");
    createUserForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const res = await apiRequest("/api/users", "POST", {
            role: document.getElementById("user-role").value,
            first_name: document.getElementById("user-first-name").value.trim(),
            last_name: document.getElementById("user-last-name").value.trim(),
            gender: document.getElementById("user-gender").value,
            email: document.getElementById("user-email").value.trim(),
            password: document.getElementById("user-password").value
        });
        if (res) {
            createUserForm.reset();
            await loadUsers();
            await loadAdminOverview();
        }
    });

    // Form: Edit User
    const editUserForm = document.getElementById("edit-user-form");
    editUserForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const userId = document.getElementById("edit-user-id").value;
        if (!userId) {
            showToast("Please click Edit on a user row first.", "error");
            return;
        }
        const res = await apiRequest("/api/users/" + encodeURIComponent(userId), "PUT", {
            first_name: document.getElementById("edit-user-first").value.trim(),
            last_name: document.getElementById("edit-user-last").value.trim(),
            gender: document.getElementById("edit-user-gender").value,
            email: document.getElementById("edit-user-email").value.trim(),
            password: document.getElementById("edit-user-password").value
        });
        if (res) {
            editUserForm.reset();
            document.getElementById("edit-user-id").value = "";
            document.getElementById("edit-user-hint").textContent = "Click \"Edit\" on a user row below to load their details.";
            await loadUsers();
            await loadAdminOverview();
        }
    });

    const cancelEditUserBtn = document.getElementById("cancel-edit-user-btn");
    if (cancelEditUserBtn && editUserForm) {
        cancelEditUserBtn.addEventListener("click", function() {
            editUserForm.reset();
            document.getElementById("edit-user-id").value = "";
            document.getElementById("edit-user-hint").textContent = "Click \"Edit\" on a user row below to load their details.";
        });
    }

    // User role filter
    const userRoleFilter = document.getElementById("user-role-filter");
    userRoleFilter.addEventListener("change", function() {
        loadUsers();
    });

    // Form: Link Guardian
    const linkForm = document.getElementById("guardian-link-form");
    linkForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const res = await apiRequest("/api/student-guardians", "POST", {
            student_number: document.getElementById("link-student-select").value,
            guardian_number: document.getElementById("link-guardian-select").value,
            relationship_type: document.getElementById("link-relationship").value.trim(),
            is_primary: document.getElementById("link-is-primary").checked
        });
        if (res) {
            linkForm.reset();
            document.getElementById("link-is-primary").checked = true;
            await loadGuardiansLinks();
        }
    });

    // Form: Edit Guardian Link
    const editLinkForm = document.getElementById("edit-guardian-link-form");
    if (editLinkForm) {
        editLinkForm.addEventListener("submit", async function(event) {
            event.preventDefault();
            const stuNum = document.getElementById("edit-link-student").value.trim();
            const grdNum = document.getElementById("edit-link-guardian").value.trim();
            if (!stuNum || !grdNum) {
                showToast("Please click Edit on a guardian link row first.", "error");
                return;
            }
            const res = await apiRequest("/api/student-guardians/" + encodeURIComponent(stuNum) + "/" + encodeURIComponent(grdNum), "PUT", {
                relationship_type: document.getElementById("edit-link-relationship").value.trim(),
                is_primary: document.getElementById("edit-link-is-primary").checked
            });
            if (res) {
                editLinkForm.reset();
                document.getElementById("edit-link-student").value = "";
                document.getElementById("edit-link-guardian").value = "";
                document.getElementById("edit-link-hint").textContent = "Click \"Edit\" on a guardian link below to update its relationship or primary contact flag.";
                await loadGuardiansLinks();
            }
        });
    }
    const cancelEditLinkBtn = document.getElementById("cancel-edit-link-btn");
    if (cancelEditLinkBtn && editLinkForm) {
        cancelEditLinkBtn.addEventListener("click", function() {
            editLinkForm.reset();
            document.getElementById("edit-link-student").value = "";
            document.getElementById("edit-link-guardian").value = "";
            document.getElementById("edit-link-hint").textContent = "Click \"Edit\" on a guardian link below to update its relationship or primary contact flag.";
        });
    }

    // Form: Placement
    const placementForm = document.getElementById("placement-form");
    placementForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const res = await apiRequest("/api/placements", "POST", {
            student_id: document.getElementById("placement-student-select").value,
            class_id: document.getElementById("placement-class-select").value,
            date_assigned: document.getElementById("placement-date").value
        });
        if (res) {
            await loadPlacements();
            await loadClasses();
            await loadPromoSourceStudents();
            await loadAdminOverview();
        }
    });

    // Form: Edit Placement
    const editPlacementForm = document.getElementById("edit-placement-form");
    if (editPlacementForm) {
        editPlacementForm.addEventListener("submit", async function(event) {
            event.preventDefault();
            const placementId = document.getElementById("edit-placement-id").value.trim();
            if (!placementId) {
                showToast("Please click Edit on a placement row first.", "error");
                return;
            }
            const res = await apiRequest("/api/placements/" + encodeURIComponent(placementId), "PUT", {
                class_id: document.getElementById("edit-placement-class-select").value,
                status: document.getElementById("edit-placement-status").value,
                date_assigned: document.getElementById("edit-placement-date").value,
                transfer_as_new: document.getElementById("edit-placement-transfer").checked
            });
            if (res) {
                editPlacementForm.reset();
                document.getElementById("edit-placement-id").value = "";
                document.getElementById("edit-placement-hint").textContent = "Click \"Edit\" on a placement row below to change class, status, or transfer a student.";
                await loadPlacements();
                await loadClasses();
                await loadStudentSubjects();
                await loadPromoSourceStudents();
                await loadAdminOverview();
            }
        });
    }

    const cancelEditPlacementBtn = document.getElementById("cancel-edit-placement-btn");
    if (cancelEditPlacementBtn) {
        cancelEditPlacementBtn.addEventListener("click", function() {
            editPlacementForm.reset();
            document.getElementById("edit-placement-id").value = "";
            document.getElementById("edit-placement-hint").textContent = "Click \"Edit\" on a placement row below to change class, status, or transfer a student.";
        });
    }

    // Form: Teaching
    const teachingForm = document.getElementById("teaching-form");
    teachingForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const res = await apiRequest("/api/teachings", "POST", {
            class_id: document.getElementById("teaching-class-select").value,
            subject_id: document.getElementById("teaching-subject-select").value,
            teacher_id: document.getElementById("teaching-teacher-select").value
        });
        if (res) {
            await loadTeachings();
        }
    });

    // Form: Edit Teaching
    const editTeachingForm = document.getElementById("edit-teaching-form");
    if (editTeachingForm) {
        editTeachingForm.addEventListener("submit", async function(event) {
            event.preventDefault();
            const teachingId = document.getElementById("edit-teaching-id").value.trim();
            if (!teachingId) {
                showToast("Please click Edit on a teaching assignment row first.", "error");
                return;
            }
            const res = await apiRequest("/api/teachings/" + encodeURIComponent(teachingId), "PUT", {
                class_id: document.getElementById("edit-teaching-class-select").value,
                subject_id: document.getElementById("edit-teaching-subject-select").value,
                teacher_id: document.getElementById("edit-teaching-teacher-select").value
            });
            if (res) {
                editTeachingForm.reset();
                document.getElementById("edit-teaching-id").value = "";
                document.getElementById("edit-teaching-hint").textContent = "Click \"Edit\" on an assignment below to reassign teacher, subject, or class.";
                await loadTeachings();
                await loadStudentSubjects();
            }
        });
    }
    const cancelEditTeachingBtn = document.getElementById("cancel-edit-teaching-btn");
    if (cancelEditTeachingBtn && editTeachingForm) {
        cancelEditTeachingBtn.addEventListener("click", function() {
            editTeachingForm.reset();
            document.getElementById("edit-teaching-id").value = "";
            document.getElementById("edit-teaching-hint").textContent = "Click \"Edit\" on an assignment below to reassign teacher, subject, or class.";
        });
    }

    // Form: Bulk Core Enrollment
    const bulkCoreForm = document.getElementById("bulk-core-form");
    bulkCoreForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const res = await apiRequest("/api/student-subjects/bulk-core", "POST", {
            class_id: document.getElementById("bulk-core-class-select").value
        });
        if (res) {
            await loadStudentSubjects();
        }
    });

    // Form: Individual Subject Enrollment
    const indivEnrollForm = document.getElementById("individual-enroll-form");
    indivEnrollForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const res = await apiRequest("/api/student-subjects", "POST", {
            class_placement_id: document.getElementById("enroll-placement-select").value,
            teaching_id: document.getElementById("enroll-teaching-select").value
        });
        if (res) {
            await loadStudentSubjects();
        }
    });

    // Promotion source class change + Promotion submit
    const promoSourceSelect = document.getElementById("promo-source-class");
    promoSourceSelect.addEventListener("change", function() {
        loadPromoSourceStudents();
    });

    const promotionForm = document.getElementById("promotion-form");
    promotionForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const checkboxes = document.querySelectorAll(".promo-student-checkbox");
        const selectedIds = [];
        for (let i = 0; i < checkboxes.length; i++) {
            if (checkboxes[i].checked) {
                selectedIds.push(checkboxes[i].value);
            }
        }
        if (selectedIds.length === 0) {
            showToast("Select at least one active student to promote.", "error");
            return;
        }
        const res = await apiRequest("/api/promotions", "POST", {
            source_class_id: document.getElementById("promo-source-class").value,
            target_class_id: document.getElementById("promo-target-class").value,
            student_ids: selectedIds
        });
        if (res) {
            await loadClasses();
            await loadPlacements();
            await loadPromoSourceStudents();
            await loadAdminOverview();
        }
    });

    // Tuition scope toggle + Issue Tuition + Record Payment
    const tuitionScopeEl = document.getElementById("tuition-scope");
    tuitionScopeEl.addEventListener("change", function() {
        const gradeGroup = document.getElementById("tuition-grade-group");
        const placementGroup = document.getElementById("tuition-placement-group");
        if (this.value === "grade") {
            gradeGroup.style.display = "flex";
            placementGroup.style.display = "none";
        } else {
            gradeGroup.style.display = "none";
            placementGroup.style.display = "flex";
        }
    });

    const issueTuitionForm = document.getElementById("issue-tuition-form");
    issueTuitionForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const scope = document.getElementById("tuition-scope").value;
        const res = await apiRequest("/api/tuition/issue", "POST", {
            scope: scope,
            grade_level: document.getElementById("tuition-grade-level").value,
            class_placement_id: document.getElementById("tuition-placement-select").value,
            billing_period: document.getElementById("tuition-billing-period").value.trim(),
            amount_due: document.getElementById("tuition-amount-due").value,
            date_due: document.getElementById("tuition-date-due").value
        });
        if (res) {
            issueTuitionForm.reset();
            await loadTuition();
            await loadAdminOverview();
        }
    });

    const recordPaymentForm = document.getElementById("record-payment-form");
    recordPaymentForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const tuitionId = document.getElementById("payment-tuition-select").value;
        if (!tuitionId) {
            showToast("No unpaid tuition invoices selected.", "error");
            return;
        }
        const res = await apiRequest("/api/payments", "POST", {
            tuition_id: tuitionId,
            guardian_id: document.getElementById("payment-guardian-select").value,
            amount_paid: document.getElementById("payment-amount").value,
            method: document.getElementById("payment-method").value,
            date_paid: document.getElementById("payment-date").value
        });
        if (res) {
            recordPaymentForm.reset();
            document.getElementById("payment-date").value = todayDateString();
            await loadTuition();
            await loadAdminOverview();
        }
    });

    // Form: Edit Tuition Invoice
    const editTuitionForm = document.getElementById("edit-tuition-form");
    if (editTuitionForm) {
        editTuitionForm.addEventListener("submit", async function(event) {
            event.preventDefault();
            const tuitionId = document.getElementById("edit-tuition-id").value.trim();
            if (!tuitionId) {
                showToast("Please click Edit on a tuition invoice row first.", "error");
                return;
            }
            const res = await apiRequest("/api/tuition/" + encodeURIComponent(tuitionId), "PUT", {
                billing_period: document.getElementById("edit-tuition-period").value.trim(),
                amount_due: document.getElementById("edit-tuition-amount").value,
                date_due: document.getElementById("edit-tuition-date").value
            });
            if (res) {
                editTuitionForm.reset();
                document.getElementById("edit-tuition-id").value = "";
                document.getElementById("edit-tuition-hint").textContent = "Click \"Edit\" on an invoice below to modify its period, amount, or due date.";
                await loadTuition();
                await loadAdminOverview();
            }
        });
    }
    const cancelEditTuitionBtn = document.getElementById("cancel-edit-tuition-btn");
    if (cancelEditTuitionBtn && editTuitionForm) {
        cancelEditTuitionBtn.addEventListener("click", function() {
            editTuitionForm.reset();
            document.getElementById("edit-tuition-id").value = "";
            document.getElementById("edit-tuition-hint").textContent = "Click \"Edit\" on an invoice below to modify its period, amount, or due date.";
        });
    }

    // Form: Edit Payment
    const editPaymentForm = document.getElementById("edit-payment-form");
    if (editPaymentForm) {
        editPaymentForm.addEventListener("submit", async function(event) {
            event.preventDefault();
            const paymentId = document.getElementById("edit-payment-id").value.trim();
            if (!paymentId) {
                showToast("Please click Edit on a payment row first.", "error");
                return;
            }
            const res = await apiRequest("/api/payments/" + encodeURIComponent(paymentId), "PUT", {
                guardian_id: document.getElementById("edit-payment-guardian-select").value,
                amount_paid: document.getElementById("edit-payment-amount").value,
                method: document.getElementById("edit-payment-method").value,
                date_paid: document.getElementById("edit-payment-date").value
            });
            if (res) {
                editPaymentForm.reset();
                document.getElementById("edit-payment-id").value = "";
                document.getElementById("edit-payment-hint").textContent = "Click \"Edit\" on a payment below to adjust guardian, amount, method, or date.";
                await loadTuition();
                await loadAdminOverview();
            }
        });
    }
    const cancelEditPaymentBtn = document.getElementById("cancel-edit-payment-btn");
    if (cancelEditPaymentBtn && editPaymentForm) {
        cancelEditPaymentBtn.addEventListener("click", function() {
            editPaymentForm.reset();
            document.getElementById("edit-payment-id").value = "";
            document.getElementById("edit-payment-hint").textContent = "Click \"Edit\" on a payment below to adjust guardian, amount, method, or date.";
        });
    }

    // Admin Attendance Controls
    const adminAttLoadBtn = document.getElementById("admin-att-load-btn");
    if (adminAttLoadBtn) {
        adminAttLoadBtn.addEventListener("click", function() {
            loadAdminAttendance();
        });
    }
    const adminAttClassSelect = document.getElementById("admin-att-class-select");
    if (adminAttClassSelect) {
        adminAttClassSelect.addEventListener("change", function() {
            loadAdminAttendance();
        });
    }
    const adminAttDateInput = document.getElementById("admin-att-date-input");
    if (adminAttDateInput) {
        adminAttDateInput.addEventListener("change", function() {
            loadAdminAttendance();
        });
    }
    const adminAttForm = document.getElementById("admin-attendance-bulk-form");
    if (adminAttForm) {
        adminAttForm.addEventListener("submit", async function(event) {
            event.preventDefault();
            const classVal = document.getElementById("admin-att-class-select").value;
            if (!classVal) {
                showToast("Select a class first.", "error");
                return;
            }
            const selects = document.querySelectorAll("#admin-attendance-body .att-status-select");
            const records = [];
            for (let i = 0; i < selects.length; i++) {
                if (!selects[i].value) continue;
                records.push({
                    class_placement_id: selects[i].getAttribute("data-placement-id"),
                    status: selects[i].value
                });
            }
            if (records.length === 0) {
                showToast("Mark at least one student first.", "error");
                return;
            }
            const res = await apiRequest("/api/attendance/bulk", "POST", {
                class_id: classVal,
                date: document.getElementById("admin-att-date-input").value,
                records: records
            });
            if (res) {
                await loadAdminAttendance();
                await loadAdminOverview();
            }
        });
    }

    // Form: Edit Semester Grade
    const editSgForm = document.getElementById("edit-semester-grade-form");
    if (editSgForm) {
        editSgForm.addEventListener("submit", async function(event) {
            event.preventDefault();
            const sgId = document.getElementById("edit-sg-id").value.trim();
            if (!sgId) {
                showToast("Please click Edit on a semester grade row first.", "error");
                return;
            }
            const res = await apiRequest("/api/admin/semester-grades/" + encodeURIComponent(sgId), "PUT", {
                final_score: document.getElementById("edit-sg-score").value,
                is_finalized: document.getElementById("edit-sg-finalized").checked,
                overridden_by_admin: document.getElementById("edit-sg-overridden").checked
            });
            if (res) {
                editSgForm.reset();
                document.getElementById("edit-sg-id").value = "";
                document.getElementById("edit-sg-overridden").checked = true;
                document.getElementById("edit-sg-hint").textContent = "Both finalized and draft semester grades appear here. Click \"Edit\" to adjust a score or lock status, or \"Unlock\" to reopen a finalized grade for teacher editing.";
                await loadAdminSemesterGrades();
            }
        });
    }
    const cancelEditSgBtn = document.getElementById("cancel-edit-sg-btn");
    if (cancelEditSgBtn && editSgForm) {
        cancelEditSgBtn.addEventListener("click", function() {
            editSgForm.reset();
            document.getElementById("edit-sg-id").value = "";
            document.getElementById("edit-sg-overridden").checked = true;
            document.getElementById("edit-sg-hint").textContent = "Both finalized and draft semester grades appear here. Click \"Edit\" to adjust a score or lock status, or \"Unlock\" to reopen a finalized grade for teacher editing.";
        });
    }

    // Delegated click handlers for dynamic Admin table/list buttons
    document.addEventListener("click", async function(event) {
        const btn = event.target.closest("[data-action]");
        if (!btn) {
            return;
        }
        const action = btn.getAttribute("data-action");
        const id = btn.getAttribute("data-id");

        if (action === "edit-year") {
            for (let i = 0; i < cachedAdminYears.length; i++) {
                if (cachedAdminYears[i].AcademicYearID === id) {
                    const y = cachedAdminYears[i];
                    document.getElementById("edit-ay-id").value = y.AcademicYearID;
                    document.getElementById("edit-ay-name").value = y.YearName;
                    document.getElementById("edit-ay-start").value = y.DateStart;
                    document.getElementById("edit-ay-end").value = y.DateEnd;
                    document.getElementById("edit-ay-active").checked = Boolean(y.IsActive);
                    document.getElementById("edit-ay-hint").textContent = "Editing " + y.AcademicYearID + " (" + y.YearName + ")";
                    break;
                }
            }
        } else if (action === "toggle-year") {
            const res = await apiRequest("/api/academic-years/" + encodeURIComponent(id) + "/toggle", "PUT", {});
            if (res) {
                await loadAcademicYears();
                await refreshAdminYearScopedData();
            }
        } else if (action === "delete-year") {
            const res = await apiRequest("/api/academic-years/" + encodeURIComponent(id), "DELETE");
            if (res) {
                if (document.getElementById("edit-ay-id").value === id) {
                    document.getElementById("edit-academic-year-form").reset();
                    document.getElementById("edit-ay-id").value = "";
                    document.getElementById("edit-ay-hint").textContent = "Click \"Edit\" on an academic year below to update or \"Remove\" to delete it.";
                }
                await loadAcademicYears();
                await refreshAdminYearScopedData();
            }
        } else if (action === "edit-class") {
            for (let i = 0; i < cachedAdminClasses.length; i++) {
                if (String(cachedAdminClasses[i].ClassID) === String(id)) {
                    const c = cachedAdminClasses[i];
                    document.getElementById("edit-class-id").value = c.ClassID;
                    document.getElementById("edit-class-year-select").value = c.AcademicYearID;
                    document.getElementById("edit-class-name").value = c.ClassName;
                    document.getElementById("edit-class-grade-select").value = c.GradeLevel;
                    document.getElementById("edit-class-homeroom-select").value = c.HomeroomTeacher;
                    document.getElementById("edit-class-hint").textContent = "Editing class #" + c.ClassID + " (" + c.ClassName + ")";
                    break;
                }
            }
        } else if (action === "delete-class") {
            const res = await apiRequest("/api/classes/" + encodeURIComponent(id), "DELETE");
            if (res) {
                if (document.getElementById("edit-class-id").value === String(id)) {
                    document.getElementById("edit-class-form").reset();
                    document.getElementById("edit-class-id").value = "";
                    document.getElementById("edit-class-hint").textContent = "Click \"Edit\" on a class below to update or \"Remove\" to delete it.";
                }
                await refreshAdminYearScopedData();
            }
        } else if (action === "edit-user") {
            for (let i = 0; i < cachedAdminUsers.length; i++) {
                if (String(cachedAdminUsers[i].UserID) === String(id)) {
                    const u = cachedAdminUsers[i];
                    document.getElementById("edit-user-id").value = u.UserID;
                    document.getElementById("edit-user-first").value = u.FirstName;
                    document.getElementById("edit-user-last").value = u.LastName;
                    document.getElementById("edit-user-gender").value = u.Gender;
                    document.getElementById("edit-user-email").value = u.Email;
                    document.getElementById("edit-user-password").value = "";
                    document.getElementById("edit-user-hint").textContent = "Editing " + u.FirstName + " " + u.LastName + " (" + u.RoleNumber + ")";
                    break;
                }
            }
        } else if (action === "toggle-user") {
            const res = await apiRequest("/api/users/" + encodeURIComponent(id) + "/toggle", "PUT", {});
            if (res) {
                await loadUsers();
                await loadAdminOverview();
            }
        } else if (action === "edit-guardian-link") {
            const stu = btn.getAttribute("data-student");
            const grd = btn.getAttribute("data-guardian");
            for (let i = 0; i < cachedAdminGuardianLinks.length; i++) {
                const l = cachedAdminGuardianLinks[i];
                if (l.StudentNumber === stu && l.GuardianNumber === grd) {
                    document.getElementById("edit-link-student").value = l.StudentNumber;
                    document.getElementById("edit-link-guardian").value = l.GuardianNumber;
                    document.getElementById("edit-link-relationship").value = l.RelationshipType || "";
                    document.getElementById("edit-link-is-primary").checked = Boolean(l.IsPrimary);
                    document.getElementById("edit-link-hint").textContent = "Editing link: " + l.StudentName + " / " + l.GuardianName;
                    break;
                }
            }
        } else if (action === "unlink-guardian") {
            const stu = btn.getAttribute("data-student");
            const grd = btn.getAttribute("data-guardian");
            const res = await apiRequest("/api/student-guardians/" + encodeURIComponent(stu) + "/" + encodeURIComponent(grd), "DELETE");
            if (res) {
                await loadGuardiansLinks();
            }
        } else if (action === "edit-subject") {
            for (let i = 0; i < cachedAdminSubjects.length; i++) {
                if (cachedAdminSubjects[i].SubjectID === id) {
                    const subj = cachedAdminSubjects[i];
                    document.getElementById("edit-subject-id").value = subj.SubjectID;
                    document.getElementById("edit-subject-name").value = subj.SubjectName;
                    document.getElementById("edit-subject-core").checked = Boolean(subj.IsCore);
                    document.getElementById("edit-subject-hint").textContent = "Editing " + subj.SubjectID + " (" + subj.SubjectName + ")";
                    break;
                }
            }
        } else if (action === "delete-subject") {
            const res = await apiRequest("/api/subjects/" + encodeURIComponent(id), "DELETE");
            if (res) {
                if (document.getElementById("edit-subject-id").value === id) {
                    document.getElementById("edit-subject-form").reset();
                    document.getElementById("edit-subject-id").value = "";
                    document.getElementById("edit-subject-core").checked = true;
                    document.getElementById("edit-subject-hint").textContent = "Click \"Edit\" on a subject below to update or \"Remove\" to delete it.";
                }
                await loadSubjects();
                await loadTeachings();
                await loadStudentSubjects();
            }
        } else if (action === "edit-placement") {
            for (let i = 0; i < cachedAdminPlacements.length; i++) {
                if (String(cachedAdminPlacements[i].ClassPlacementID) === String(id)) {
                    const p = cachedAdminPlacements[i];
                    document.getElementById("edit-placement-id").value = p.ClassPlacementID;
                    document.getElementById("edit-placement-class-select").value = String(p.ClassID);
                    document.getElementById("edit-placement-status").value = p.Status;
                    document.getElementById("edit-placement-date").value = p.DateAssigned;
                    document.getElementById("edit-placement-transfer").checked = false;
                    document.getElementById("edit-placement-hint").textContent =
                        "Editing placement #" + p.ClassPlacementID + " for " + p.StudentName + " (" + p.StudentID + ")";
                    break;
                }
            }
        } else if (action === "delete-placement") {
            const res = await apiRequest("/api/placements/" + encodeURIComponent(id), "DELETE");
            if (res) {
                if (document.getElementById("edit-placement-id").value === String(id)) {
                    document.getElementById("edit-placement-form").reset();
                    document.getElementById("edit-placement-id").value = "";
                    document.getElementById("edit-placement-hint").textContent = "Click \"Edit\" on a placement row below to change class, status, or transfer a student.";
                }
                await loadPlacements();
                await loadClasses();
                await loadStudentSubjects();
                await loadPromoSourceStudents();
                await loadAdminOverview();
            }
        } else if (action === "edit-teaching") {
            for (let i = 0; i < cachedAdminTeachings.length; i++) {
                if (String(cachedAdminTeachings[i].TeachingID) === String(id)) {
                    const t = cachedAdminTeachings[i];
                    document.getElementById("edit-teaching-id").value = t.TeachingID;
                    document.getElementById("edit-teaching-class-select").value = String(t.ClassID);
                    document.getElementById("edit-teaching-subject-select").value = t.SubjectID;
                    document.getElementById("edit-teaching-teacher-select").value = t.TeacherID;
                    document.getElementById("edit-teaching-hint").textContent =
                        "Editing #" + t.TeachingID + ": " + t.ClassName + " - " + t.SubjectName;
                    break;
                }
            }
        } else if (action === "delete-teaching") {
            const res = await apiRequest("/api/teachings/" + encodeURIComponent(id), "DELETE");
            if (res) {
                await loadTeachings();
            }
        } else if (action === "delete-student-subject") {
            const res = await apiRequest("/api/student-subjects/" + encodeURIComponent(id), "DELETE");
            if (res) {
                await loadStudentSubjects();
            }
        } else if (action === "edit-tuition") {
            for (let i = 0; i < cachedAdminInvoices.length; i++) {
                if (String(cachedAdminInvoices[i].TuitionID) === String(id)) {
                    const inv = cachedAdminInvoices[i];
                    document.getElementById("edit-tuition-id").value = inv.TuitionID;
                    document.getElementById("edit-tuition-period").value = inv.BillingPeriod;
                    document.getElementById("edit-tuition-amount").value = inv.AmountDue;
                    document.getElementById("edit-tuition-date").value = inv.DateDue;
                    document.getElementById("edit-tuition-hint").textContent =
                        "Editing invoice #" + inv.TuitionID + " for " + inv.StudentName;
                    break;
                }
            }
        } else if (action === "delete-tuition") {
            const res = await apiRequest("/api/tuition/" + encodeURIComponent(id), "DELETE");
            if (res) {
                if (document.getElementById("edit-tuition-id").value === String(id)) {
                    document.getElementById("edit-tuition-form").reset();
                    document.getElementById("edit-tuition-id").value = "";
                    document.getElementById("edit-tuition-hint").textContent = "Click \"Edit\" on an invoice below to modify its period, amount, or due date.";
                }
                await loadTuition();
                await loadAdminOverview();
            }
        } else if (action === "edit-payment") {
            for (let i = 0; i < cachedAdminPayments.length; i++) {
                if (String(cachedAdminPayments[i].PaymentID) === String(id)) {
                    const p = cachedAdminPayments[i];
                    document.getElementById("edit-payment-id").value = p.PaymentID;
                    document.getElementById("edit-payment-guardian-select").value = p.GuardianID;
                    document.getElementById("edit-payment-amount").value = p.AmountPaid;
                    document.getElementById("edit-payment-method").value = p.Method || "Bank Transfer";
                    document.getElementById("edit-payment-date").value = p.DatePaid;
                    document.getElementById("edit-payment-hint").textContent =
                        "Editing payment #" + p.PaymentID + " (" + p.StudentName + " - " + p.BillingPeriod + ")";
                    break;
                }
            }
        } else if (action === "delete-payment") {
            const res = await apiRequest("/api/payments/" + encodeURIComponent(id), "DELETE");
            if (res) {
                if (document.getElementById("edit-payment-id").value === String(id)) {
                    document.getElementById("edit-payment-form").reset();
                    document.getElementById("edit-payment-id").value = "";
                    document.getElementById("edit-payment-hint").textContent = "Click \"Edit\" on a payment below to adjust guardian, amount, method, or date.";
                }
                await loadTuition();
                await loadAdminOverview();
            }
        } else if (action === "admin-pick-att-date") {
            const pickedDate = btn.getAttribute("data-date");
            if (pickedDate && document.getElementById("admin-att-date-input")) {
                document.getElementById("admin-att-date-input").value = pickedDate;
                await loadAdminAttendance();
            }
        } else if (action === "delete-attendance") {
            const res = await apiRequest("/api/attendance/" + encodeURIComponent(id), "DELETE");
            if (res) {
                await loadAdminAttendance();
                await loadAdminOverview();
            }
        } else if (action === "edit-semester-grade") {
            for (let i = 0; i < cachedAdminSemesterGrades.length; i++) {
                if (String(cachedAdminSemesterGrades[i].SemesterGradeID) === String(id)) {
                    const sg = cachedAdminSemesterGrades[i];
                    document.getElementById("edit-sg-id").value = sg.SemesterGradeID;
                    document.getElementById("edit-sg-score").value = sg.FinalScore;
                    document.getElementById("edit-sg-finalized").checked = Boolean(sg.IsFinalized);
                    document.getElementById("edit-sg-overridden").checked = Boolean(sg.OverriddenByAdmin);
                    document.getElementById("edit-sg-hint").textContent =
                        "Editing " + sg.StudentName + " — " + sg.SubjectName + " (" + sg.Semester + ")";
                    break;
                }
            }
        } else if (action === "unlock-semester-grade") {
            const res = await apiRequest("/api/admin/semester-grades/" + encodeURIComponent(id) + "/unlock", "PUT", {});
            if (res) {
                await loadAdminSemesterGrades();
            }
        } else if (action === "delete-semester-grade") {
            const res = await apiRequest("/api/admin/semester-grades/" + encodeURIComponent(id), "DELETE");
            if (res) {
                if (document.getElementById("edit-sg-id").value === String(id)) {
                    document.getElementById("edit-semester-grade-form").reset();
                    document.getElementById("edit-sg-id").value = "";
                    document.getElementById("edit-sg-overridden").checked = true;
                    document.getElementById("edit-sg-hint").textContent = "Both finalized and draft semester grades appear here. Click \"Edit\" to adjust a score or lock status, or \"Unlock\" to reopen a finalized grade for teacher editing.";
                }
                await loadAdminSemesterGrades();
            }
        }
    });
}

// ============================================================================
// TEACHER PORTAL LOADERS & ACTIONS
// ============================================================================

async function loadTeacherLoad() {
    const yearToggle = document.getElementById("teacher-active-year-only");
    const activeQuery = (yearToggle && yearToggle.checked) ? "?active_only=1" : "";
    const res = await apiRequest("/api/teacher/load" + activeQuery, "GET");
    if (!res || !res.data) {
        return;
    }

    const homerooms = res.data.homeroom_classes || [];
    const teachings = res.data.teachings || [];

    // Render Homeroom classes & rosters
    const hrContainer = document.getElementById("teacher-homeroom-container");
    if (hrContainer) {
        if (homerooms.length === 0) {
            hrContainer.innerHTML = '<p class="muted-text">No homeroom classes assigned.</p>';
        } else {
            let hrHtml = "";
            for (let i = 0; i < homerooms.length; i++) {
                const hc = homerooms[i];
                hrHtml += '<div style="margin-bottom: 16px;">';
                hrHtml += "<h3>" + escapeHtml(hc.ClassName) + " (Grade " + escapeHtml(hc.GradeLevel) + " &bull; " + escapeHtml(hc.YearName) + ")</h3>";
                hrHtml += '<div class="table-wrapper" style="margin-top: 8px;"><table><thead><tr><th>Student ID</th><th>Name</th><th>Email</th><th>Report Card</th></tr></thead><tbody>';
                const roster = hc.roster || [];
                if (roster.length === 0) {
                    hrHtml += '<tr><td colspan="4" class="muted-text">No active students.</td></tr>';
                } else {
                    for (let j = 0; j < roster.length; j++) {
                        const s = roster[j];
                        hrHtml += "<tr>";
                        hrHtml += "<td><code>" + escapeHtml(s.StudentID) + "</code></td>";
                        hrHtml += "<td><strong>" + escapeHtml(s.StudentName) + "</strong></td>";
                        hrHtml += "<td>" + escapeHtml(s.Email) + "</td>";
                        hrHtml += '<td><a href="/report-card/' + encodeURIComponent(s.StudentID) + '?semester=S1" class="btn btn-secondary btn-sm">View Report Card</a></td>';
                        hrHtml += "</tr>";
                    }
                }
                hrHtml += "</tbody></table></div></div>";
            }
            hrContainer.innerHTML = hrHtml;
        }
    }

    // Render Teaching sections & dropdowns
    const tgContainer = document.getElementById("teacher-teachings-container");
    const gbTeachingSelect = document.getElementById("gb-teaching-select");
    let tgOptions = "";

    if (tgContainer) {
        if (teachings.length === 0) {
            tgContainer.innerHTML = '<p class="muted-text">No subject teaching assignments found.</p>';
        } else {
            let tgHtml = '<div class="table-wrapper"><table><thead><tr><th>Class</th><th>Subject</th><th>Academic Year</th><th>Enrolled Students (Alphabetical)</th></tr></thead><tbody>';
            for (let i = 0; i < teachings.length; i++) {
                const t = teachings[i];
                const roster = t.roster || [];
                let namesList = "";
                for (let j = 0; j < roster.length; j++) {
                    if (j > 0) {
                        namesList += ", ";
                    }
                    namesList += escapeHtml(roster[j].StudentName);
                }
                tgHtml += "<tr>";
                tgHtml += "<td><strong>" + escapeHtml(t.ClassName) + "</strong></td>";
                tgHtml += "<td>" + escapeHtml(t.SubjectName) + " (" + escapeHtml(t.SubjectID) + ")</td>";
                tgHtml += "<td>" + escapeHtml(t.YearName) + "</td>";
                tgHtml += "<td>" + (namesList || '<span class="muted-text">No enrolled students</span>') + "</td>";
                tgHtml += "</tr>";

                tgOptions += '<option value="' + t.TeachingID + '">' + escapeHtml(t.ClassName) + " &mdash; " + escapeHtml(t.SubjectName) + " (" + escapeHtml(t.YearName) + ")</option>";
            }
            tgHtml += "</tbody></table></div>";
            tgContainer.innerHTML = tgHtml;
        }
    }

    if (gbTeachingSelect) {
        gbTeachingSelect.innerHTML = tgOptions;
    }

    // Homeroom classes only for Attendance
    const attClassSelect = document.getElementById("att-class-select");
    const attBody = document.getElementById("teacher-attendance-body");

    let homeroomOpts = "";
    for (let i = 0; i < homerooms.length; i++) {
        const hc = homerooms[i];
        homeroomOpts += '<option value="' + hc.ClassID + '">' + escapeHtml(hc.ClassName) + " (" + escapeHtml(hc.YearName) + ")</option>";
    }
    if (attClassSelect) {
        if (homerooms.length === 0) {
            attClassSelect.innerHTML = '<option value="">No homeroom classes assigned</option>';
            if (attBody) {
                attBody.innerHTML = '<tr><td colspan="5" class="muted-text">Only homeroom teachers can update class attendance.</td></tr>';
            }
        } else {
            attClassSelect.innerHTML = homeroomOpts;
        }
    }

    if (homerooms.length > 0) {
        await loadAttendance();
    } else {
        const teacherStatusEl = document.getElementById("teacher-att-date-status");
        const teacherDatesEl = document.getElementById("teacher-att-logged-dates");
        const attDateEl = document.getElementById("att-date-input");
        renderLoggedAttendanceDates([], attDateEl ? attDateEl.value : "", 0, 0, teacherStatusEl, teacherDatesEl, "teacher-pick-att-date");
    }
    if (teachings.length > 0) {
        await loadGrades();
    } else {
        document.getElementById("gb-total-weight").textContent = "0.00%";
        document.getElementById("gb-remaining-weight").textContent = "100.00%";
        document.getElementById("gb-finalized-badge").innerHTML = "";
        const finBtn = document.getElementById("finalize-semester-btn");
        const finHint = document.getElementById("gb-finalize-hint");
        if (finBtn) {
            finBtn.disabled = true;
        }
        if (finHint) {
            finHint.textContent = "";
        }
        const assessBody = document.getElementById("assessments-list-body");
        const stuBody = document.getElementById("gradebook-students-body");
        const gradeAssessSelect = document.getElementById("grade-assessment-select");
        const gradeStudentSelect = document.getElementById("grade-student-select");
        if (assessBody) {
            assessBody.innerHTML = '<tr><td colspan="6" class="muted-text">No subject sections available for the selected academic year filter.</td></tr>';
        }
        if (stuBody) {
            stuBody.innerHTML = '<tr><td colspan="6" class="muted-text">No subject sections available for the selected academic year filter.</td></tr>';
        }
        if (gradeAssessSelect) {
            gradeAssessSelect.innerHTML = "";
        }
        if (gradeStudentSelect) {
            gradeStudentSelect.innerHTML = "";
        }
    }
}

async function loadAttendance() {
    const classSelect = document.getElementById("att-class-select");
    const dateInput = document.getElementById("att-date-input");
    const tbody = document.getElementById("teacher-attendance-body");
    const statusEl = document.getElementById("teacher-att-date-status");
    const datesEl = document.getElementById("teacher-att-logged-dates");
    if (!classSelect || !dateInput || !tbody || !classSelect.value) {
        renderLoggedAttendanceDates([], dateInput ? dateInput.value : "", 0, 0, statusEl, datesEl, "teacher-pick-att-date");
        return;
    }

    const url = "/api/attendance?class_id=" + encodeURIComponent(classSelect.value) + "&date=" + encodeURIComponent(dateInput.value);
    const res = await apiRequest(url, "GET");
    if (!res || !res.data) {
        return;
    }
    const roster = res.data.roster || [];
    renderAttendanceSheetRows(roster, tbody);
    renderLoggedAttendanceDates(
        res.data.logged_dates || [],
        res.data.date || dateInput.value,
        roster.length,
        res.data.selected_date_logged_count || 0,
        statusEl,
        datesEl,
        "teacher-pick-att-date"
    );
}

async function loadGrades() {
    const teachingSelect = document.getElementById("gb-teaching-select");
    const semesterSelect = document.getElementById("gb-semester-select");
    if (!teachingSelect || !semesterSelect || !teachingSelect.value) {
        return;
    }

    const url = "/api/assessments?teaching_id=" + encodeURIComponent(teachingSelect.value) + "&semester=" + encodeURIComponent(semesterSelect.value);
    const res = await apiRequest(url, "GET");
    if (!res || !res.data) {
        return;
    }

    const data = res.data;
    cachedTeacherGradebook = data;
    const assessments = data.assessments || [];
    const students = data.students || [];
    currentGradebookTotalWeight = Number(data.total_weight || 0);

    document.getElementById("gb-total-weight").textContent = Number(data.total_weight).toFixed(2) + "%";
    document.getElementById("gb-remaining-weight").textContent = Number(data.remaining_weight).toFixed(2) + "%";
    document.getElementById("gb-finalized-badge").innerHTML = data.any_finalized ? renderBadge("Finalized") : renderBadge("In Progress");

    const finalizeBtn = document.getElementById("finalize-semester-btn");
    const finalizeHint = document.getElementById("gb-finalize-hint");
    if (finalizeBtn) {
        finalizeBtn.disabled = !data.can_finalize;
        finalizeBtn.title = data.finalize_block_reason || "Finalize all semester grades";
    }
    if (finalizeHint) {
        finalizeHint.textContent = data.can_finalize
            ? "All scores entered (100% weight) — ready to finalize."
            : (data.finalize_block_reason || "");
    }

    // Populate assessments table & grade-entry dropdown
    const assessBody = document.getElementById("assessments-list-body");
    const gradeAssessSelect = document.getElementById("grade-assessment-select");
    let assessHtml = "";
    let assessOpts = "";

    for (let i = 0; i < assessments.length; i++) {
        const a = assessments[i];
        assessHtml += "<tr>";
        assessHtml += '<td><button type="button" class="link-btn" data-action="view-assessment" data-id="' + a.AssessmentID + '">' + escapeHtml(a.Title) + "</button></td>";
        assessHtml += "<td>" + escapeHtml(a.Type) + "</td>";
        assessHtml += "<td>" + Number(a.Weight).toFixed(2) + "%</td>";
        assessHtml += "<td>" + Number(a.MaxScore).toFixed(2) + "</td>";
        assessHtml += "<td>" + escapeHtml(a.DateDue || "-") + "</td>";
        assessHtml += '<td class="inline-controls">';
        assessHtml += '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-assessment" data-id="' + a.AssessmentID + '">Edit</button>';
        assessHtml += '<button type="button" class="btn btn-danger btn-sm" data-action="delete-assessment" data-id="' + a.AssessmentID + '">Delete</button>';
        assessHtml += "</td>";
        assessHtml += "</tr>";

        assessOpts += '<option value="' + a.AssessmentID + '">' + escapeHtml(a.Title) + " (Max: " + Number(a.MaxScore).toFixed(0) + ", Weight: " + Number(a.Weight).toFixed(0) + "%)</option>";
    }

    if (assessBody) {
        assessBody.innerHTML = assessHtml || '<tr><td colspan="6" class="muted-text">No assessments created for this semester yet.</td></tr>';
    }
    if (gradeAssessSelect) {
        gradeAssessSelect.innerHTML = assessOpts;
    }

    // Populate students gradebook table & student dropdown
    const stuBody = document.getElementById("gradebook-students-body");
    const gradeStudentSelect = document.getElementById("grade-student-select");
    let stuHtml = "";
    let stuOpts = "";

    for (let i = 0; i < students.length; i++) {
        const s = students[i];
        stuOpts += '<option value="' + s.ClassPlacementID + '">' + escapeHtml(s.StudentName) + " (" + escapeHtml(s.StudentID) + ")</option>";

        let detailsHtml = "";
        for (let j = 0; j < assessments.length; j++) {
            const a = assessments[j];
            const sub = s.grades ? s.grades[String(a.AssessmentID)] : null;
            let scoreText = "Not graded";
            if (sub && sub.Score !== null && sub.Score !== undefined) {
                scoreText = Number(sub.Score).toFixed(2) + " / " + Number(a.MaxScore).toFixed(0);
            } else if (sub && sub.FilePath) {
                scoreText = "Submitted (Ungraded)";
            }
            detailsHtml += '<div class="grade-entry-row">';
            detailsHtml += "<span><strong>" + escapeHtml(a.Title) + ":</strong> " + escapeHtml(scoreText);
            if (sub && sub.FilePath) {
                detailsHtml += ' <span class="muted-text">[' + escapeHtml(sub.FilePath) + "]</span>";
            }
            detailsHtml += "</span>";
            detailsHtml += '<span class="inline-controls">';
            detailsHtml += '<button type="button" class="btn btn-secondary btn-xs" data-action="edit-grade" data-placement="' + s.ClassPlacementID + '" data-assessment="' + a.AssessmentID + '">Edit</button>';
            if (sub && sub.GradeID && !s.IsFinalized) {
                detailsHtml += '<button type="button" class="btn btn-danger btn-xs" data-action="delete-grade" data-id="' + sub.GradeID + '">Clear</button>';
            }
            detailsHtml += "</span>";
            detailsHtml += "</div>";
        }
        if (!detailsHtml) {
            detailsHtml = '<span class="muted-text">No assessments yet</span>';
        }

        const semesterStatus = s.IsFinalized ? renderBadge("Finalized") : renderBadge("In Progress");
        const displayedScore = s.IsFinalized && s.SavedFinalScore !== null ? s.SavedFinalScore : s.ComputedWeightedScore;

        stuHtml += "<tr>";
        stuHtml += "<td><code>" + escapeHtml(s.StudentID) + "</code></td>";
        stuHtml += "<td><strong>" + escapeHtml(s.StudentName) + "</strong></td>";
        stuHtml += "<td>" + detailsHtml + "</td>";
        stuHtml += "<td><strong>" + Number(displayedScore).toFixed(2) + "%</strong></td>";
        stuHtml += "<td>" + semesterStatus + "</td>";
        stuHtml += '<td><a href="/report-card/' + encodeURIComponent(s.StudentID) + "?semester=" + encodeURIComponent(semesterSelect.value) + '" class="btn btn-secondary btn-sm">Report Card</a></td>';
        stuHtml += "</tr>";
    }

    if (stuBody) {
        stuBody.innerHTML = stuHtml || '<tr><td colspan="6" class="muted-text">No students enrolled in this subject section.</td></tr>';
    }
    if (gradeStudentSelect) {
        gradeStudentSelect.innerHTML = stuOpts;
    }
    prefillGradeEntry(cachedTeacherGradebook, "grade-student-select", "grade-assessment-select", "grade-score-input", "grade-feedback-input");
}

function initTeacherDashboard() {
    initTimetable();
    const attDateInput = document.getElementById("att-date-input");
    if (attDateInput) {
        attDateInput.value = todayDateString();
    }

    const teacherActiveYearToggle = document.getElementById("teacher-active-year-only");
    if (teacherActiveYearToggle) {
        teacherActiveYearToggle.addEventListener("change", async function() {
            await loadTeacherLoad();
            showToast(
                teacherActiveYearToggle.checked ? "Showing active academic year only." : "Showing all academic years.",
                "info"
            );
        });
    }

    loadTeacherLoad();

    document.getElementById("att-load-btn").addEventListener("click", function() {
        loadAttendance();
    });
    document.getElementById("att-class-select").addEventListener("change", function() {
        loadAttendance();
    });
    document.getElementById("att-date-input").addEventListener("change", function() {
        loadAttendance();
    });

    const attForm = document.getElementById("attendance-bulk-form");
    attForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const selects = document.querySelectorAll("#teacher-attendance-body .att-status-select");
        const records = [];
        for (let i = 0; i < selects.length; i++) {
            if (!selects[i].value) continue;
            records.push({
                class_placement_id: selects[i].getAttribute("data-placement-id"),
                status: selects[i].value
            });
        }
        if (records.length === 0) {
            showToast("Mark at least one student first.", "error");
            return;
        }
        const res = await apiRequest("/api/attendance/bulk", "POST", {
            class_id: document.getElementById("att-class-select").value,
            date: document.getElementById("att-date-input").value,
            records: records
        });
        if (res) {
            await loadAttendance();
        }
    });

    document.getElementById("gb-load-btn").addEventListener("click", function() {
        loadGrades();
    });
    document.getElementById("gb-teaching-select").addEventListener("change", function() {
        loadGrades();
    });
    document.getElementById("gb-semester-select").addEventListener("change", function() {
        loadGrades();
    });

    function resetTeacherAssessForm() {
        const form = document.getElementById("create-assessment-form");
        if (!form) {
            return;
        }
        form.reset();
        document.getElementById("assess-edit-id").value = "";
        document.getElementById("assess-max-score").value = "100";
        document.getElementById("assess-submit-btn").textContent = "Add Assessment";
        document.getElementById("assess-cancel-edit-btn").style.display = "none";
    }

    const createAssessForm = document.getElementById("create-assessment-form");
    createAssessForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const editId = document.getElementById("assess-edit-id").value.trim();
        const newWeight = Number(document.getElementById("assess-weight").value);
        let oldWeight = 0;
        if (editId && cachedTeacherGradebook && cachedTeacherGradebook.assessments) {
            for (let i = 0; i < cachedTeacherGradebook.assessments.length; i++) {
                if (String(cachedTeacherGradebook.assessments[i].AssessmentID) === String(editId)) {
                    oldWeight = Number(cachedTeacherGradebook.assessments[i].Weight || 0);
                    break;
                }
            }
        }
        if ((currentGradebookTotalWeight - oldWeight) + newWeight > 100.0) {
            const remaining = (100.0 - (currentGradebookTotalWeight - oldWeight)).toFixed(2);
            showToast("Weight exceeds 100%. Max allowed weight is " + remaining + "%.", "error");
            return;
        }
        const payload = {
            teaching_id: document.getElementById("gb-teaching-select").value,
            semester: document.getElementById("gb-semester-select").value,
            title: document.getElementById("assess-title").value.trim(),
            type: document.getElementById("assess-type").value,
            weight: newWeight,
            max_score: document.getElementById("assess-max-score").value,
            date_due: document.getElementById("assess-due-date").value,
            description: document.getElementById("assess-description").value
        };
        const url = editId ? ("/api/assessments/" + encodeURIComponent(editId)) : "/api/assessments";
        const method = editId ? "PUT" : "POST";
        const res = await apiRequest(url, method, payload);
        if (res) {
            resetTeacherAssessForm();
            await loadGrades();
        }
    });

    const cancelTeacherAssessBtn = document.getElementById("assess-cancel-edit-btn");
    if (cancelTeacherAssessBtn) {
        cancelTeacherAssessBtn.addEventListener("click", resetTeacherAssessForm);
    }

    document.getElementById("grade-student-select").addEventListener("change", function() {
        prefillGradeEntry(cachedTeacherGradebook, "grade-student-select", "grade-assessment-select", "grade-score-input", "grade-feedback-input");
    });
    document.getElementById("grade-assessment-select").addEventListener("change", function() {
        prefillGradeEntry(cachedTeacherGradebook, "grade-student-select", "grade-assessment-select", "grade-score-input", "grade-feedback-input");
    });

    const enterGradeForm = document.getElementById("enter-grade-form");
    enterGradeForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const res = await apiRequest("/api/grades", "POST", {
            class_placement_id: document.getElementById("grade-student-select").value,
            assessment_id: document.getElementById("grade-assessment-select").value,
            score: document.getElementById("grade-score-input").value,
            feedback: document.getElementById("grade-feedback-input").value.trim()
        });
        if (res) {
            await loadGrades();
        }
    });

    document.getElementById("finalize-semester-btn").addEventListener("click", async function() {
        const res = await apiRequest("/api/semester-grades/finalize", "POST", {
            teaching_id: document.getElementById("gb-teaching-select").value,
            semester: document.getElementById("gb-semester-select").value
        });
        if (res) {
            await loadGrades();
        }
    });

    document.addEventListener("click", async function(event) {
        const btn = event.target.closest("[data-action]");
        if (!btn) {
            return;
        }
        const action = btn.getAttribute("data-action");
        const id = btn.getAttribute("data-id");

        if (action === "view-assessment") {
            showTeacherAssessment(id);
        } else if (action === "teacher-pick-att-date") {
            const pickedDate = btn.getAttribute("data-date");
            if (pickedDate && document.getElementById("att-date-input")) {
                document.getElementById("att-date-input").value = pickedDate;
                await loadAttendance();
            }
        } else if (action === "delete-attendance") {
            const res = await apiRequest("/api/attendance/" + encodeURIComponent(id), "DELETE");
            if (res) {
                await loadAttendance();
            }
        } else if (action === "edit-assessment") {
            const assessments = (cachedTeacherGradebook && cachedTeacherGradebook.assessments) ? cachedTeacherGradebook.assessments : [];
            for (let i = 0; i < assessments.length; i++) {
                if (String(assessments[i].AssessmentID) === String(id)) {
                    const a = assessments[i];
                    document.getElementById("assess-edit-id").value = a.AssessmentID;
                    document.getElementById("assess-title").value = a.Title;
                    document.getElementById("assess-type").value = a.Type;
                    document.getElementById("assess-weight").value = a.Weight;
                    document.getElementById("assess-max-score").value = a.MaxScore;
                    document.getElementById("assess-due-date").value = a.DateDue || "";
                    document.getElementById("assess-description").value = a.Description || "";
                    document.getElementById("assess-submit-btn").textContent = "Save Assessment";
                    document.getElementById("assess-cancel-edit-btn").style.display = "inline-block";
                    break;
                }
            }
        } else if (action === "delete-assessment") {
            const res = await apiRequest("/api/assessments/" + encodeURIComponent(id), "DELETE");
            if (res) {
                resetTeacherAssessForm();
                await loadGrades();
            }
        } else if (action === "edit-grade") {
            const cpId = btn.getAttribute("data-placement");
            const assessId = btn.getAttribute("data-assessment");
            document.getElementById("grade-student-select").value = cpId;
            document.getElementById("grade-assessment-select").value = assessId;
            prefillGradeEntry(cachedTeacherGradebook, "grade-student-select", "grade-assessment-select", "grade-score-input", "grade-feedback-input");
        } else if (action === "delete-grade") {
            const res = await apiRequest("/api/grades/" + encodeURIComponent(id), "DELETE");
            if (res) {
                await loadGrades();
            }
        }
    });
}

// ============================================================================
// ASSESSMENT POP-UP
// ============================================================================

function openAssessmentDialog(assessment, context, bodyHtml) {
    let dialog = document.getElementById("assess-dialog");
    if (!dialog) {
        dialog = document.createElement("dialog");
        dialog.id = "assess-dialog";
        dialog.className = "assess-dialog";
        document.body.appendChild(dialog);
        dialog.addEventListener("click", function(event) {
            const action = event.target.closest("[data-action]");
            if (event.target.closest(".dialog-close") || action || event.target === dialog) dialog.close();
            if (action) {
                const formId = action.getAttribute("data-action") === "edit-grade" ? "enter-grade-form" : "create-assessment-form";
                document.getElementById(formId).scrollIntoView({ block: "center" });
            }
        });
    }
    const facts = [
        ["Type", assessment.Type], ["Semester", assessment.Semester], ["Due", assessment.DateDue || "No due date"],
        ["Weight", Number(assessment.Weight) + "%"], ["Max score", Number(assessment.MaxScore)]
    ];
    dialog.innerHTML = '<div class="dialog-body"><div class="card-header"><div><h2 class="card-title">' + escapeHtml(assessment.Title) +
        '</h2><p class="muted-text">' + escapeHtml(context) + '</p></div><button type="button" class="btn btn-secondary btn-sm dialog-close">Close</button></div>' +
        '<dl class="assess-facts">' + facts.map(f => "<div><dt>" + f[0] + "</dt><dd>" + escapeHtml(f[1]) + "</dd></div>").join("") + "</dl>" +
        "<h3>Instructions</h3>" +
        '<p class="assess-instructions">' + escapeHtml(assessment.Description || "No instructions have been added.") + "</p>" +
        bodyHtml + "</div>";
    if (!dialog.open) dialog.showModal();
}

function showStudentAssessment(id) {
    const a = cachedStudentAssessments.find(x => String(x.AssessmentID) === String(id));
    if (!a) return;
    const graded = a.Score !== null && a.Score !== undefined;
    const link = /^https?:\/\//i.test(a.FilePath || "")
        ? '<a href="' + escapeHtml(a.FilePath) + '" target="_blank" rel="noopener">' + escapeHtml(a.FilePath) + "</a>"
        : escapeHtml(a.FilePath || "Nothing submitted yet.");
    let html = "<h3>Your submission</h3><p>" + link + (a.SubmittedAt ? '<br><span class="muted-text">Submitted ' + escapeHtml(a.SubmittedAt) + "</span>" : "") + "</p>";
    if (a.IsFinalized) {
        html += '<p class="muted-text">Grades are finalized, so submissions are closed.</p>';
    } else {
        html += '<form id="dialog-submit-form" class="inline-controls"><input type="text" id="dialog-file-path" maxlength="255" aria-label="Submission link or note" placeholder="Link or note" required value="' + escapeHtml(a.FilePath || "") + '"><button type="submit" class="btn btn-primary">Submit coursework</button></form>';
    }
    html += "<h3>Result</h3><p>" + (graded ? "<strong>" + Number(a.Score) + " / " + Number(a.MaxScore) + "</strong>" : "Not graded yet.") + "</p>";
    if (a.Feedback) html += '<p class="assess-instructions">' + escapeHtml(a.Feedback) + "</p>";
    openAssessmentDialog(a, a.SubjectName + " with " + a.TeacherName, html);
    const form = document.getElementById("dialog-submit-form");
    if (form) form.addEventListener("submit", async function(event) {
        event.preventDefault();
        const res = await apiRequest("/api/submissions", "POST", {
            assessment_id: a.AssessmentID,
            file_path: document.getElementById("dialog-file-path").value.trim()
        });
        if (res) {
            await loadStudentDashboard();
            showStudentAssessment(id);
        }
    });
}

function showTeacherAssessment(id) {
    const book = cachedTeacherGradebook;
    const a = book && book.assessments.find(x => String(x.AssessmentID) === String(id));
    if (!a) return;
    let graded = 0, waiting = 0, rows = "";
    book.students.forEach(s => {
        const sub = (s.grades && s.grades[String(a.AssessmentID)]) || {};
        const hasScore = sub.Score !== null && sub.Score !== undefined;
        if (hasScore) graded++;
        else if (sub.FilePath) waiting++;
        rows += "<tr><td>" + escapeHtml(s.StudentName) + "</td><td>" + escapeHtml(sub.FilePath || "-") + "</td><td>" +
            (hasScore ? Number(sub.Score) + " / " + Number(a.MaxScore) : "-") + "</td><td>" +
            (s.IsFinalized ? "Finalized" : '<button type="button" class="btn btn-secondary btn-xs" data-action="edit-grade" data-placement="' + s.ClassPlacementID + '" data-assessment="' + a.AssessmentID + '">Grade</button>') + "</td></tr>";
    });
    const html = "<h3>Students</h3><p>" + graded + " graded, " + waiting + " waiting to be graded, " + (book.students.length - graded - waiting) + " with nothing yet.</p>" +
        '<div class="table-wrapper"><table><thead><tr><th>Student</th><th>Submission</th><th>Score</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
        (book.any_finalized ? "" : '<p><button type="button" class="btn btn-primary" data-action="edit-assessment" data-id="' + a.AssessmentID + '">Edit assessment</button></p>');
    openAssessmentDialog(a, book.teaching.SubjectName + ", " + book.teaching.ClassName, html);
}

// ============================================================================
// STUDENT ATTENDANCE
// ============================================================================

let studentAttendanceLogs = [];
let attendanceMonth = new Date();

function renderStudentAttendance(data) {
    studentAttendanceLogs = data.attendance_logs || [];
    const sum = data.attendance_summary || {};
    const stats = [["Attendance rate", sum.attendance_pct + "%"], ["Present", sum.present_count], ["Late", sum.late_count], ["Excused", sum.excused_count], ["Absent", sum.absent_count]];
    document.getElementById("stu-att-stats").innerHTML = stats.map(s => '<div class="stat-card"><div class="stat-label">' + s[0] + '</div><div class="stat-value">' + s[1] + "</div></div>").join("");
    const checkin = data.checkin || {};
    document.getElementById("checkin-message").textContent = checkin.message || "";
    document.getElementById("checkin-btn").disabled = !checkin.can_check_in;
    renderAttendanceMonth();
}

function renderAttendanceMonth() {
    const year = attendanceMonth.getFullYear(), month = attendanceMonth.getMonth();
    const byDate = {};
    studentAttendanceLogs.forEach(l => byDate[l.DateAttended] = l.Status);
    document.getElementById("att-month-title").textContent = attendanceMonth.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    let html = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => "<b>" + d + "</b>").join("");
    html += "<span></span>".repeat((new Date(year, month, 1).getDay() + 6) % 7);
    const days = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= days; day++) {
        const key = year + "-" + String(month + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
        const status = byDate[key] || "";
        html += '<div class="att-day ' + status.toLowerCase() + (key === todayDateString() ? " today" : "") + '">' + day + "<small>" + status + "</small></div>";
    }
    document.getElementById("att-calendar").innerHTML = html;
}

function setupCheckin() {
    document.getElementById("checkin-btn").addEventListener("click", async function() {
        this.disabled = true;
        await apiRequest("/api/attendance/checkin", "POST", {});
        await loadStudentDashboard();
    });
    const move = step => {
        attendanceMonth = new Date(attendanceMonth.getFullYear(), attendanceMonth.getMonth() + step, 1);
        renderAttendanceMonth();
    };
    document.getElementById("att-prev").addEventListener("click", () => move(-1));
    document.getElementById("att-next").addEventListener("click", () => move(1));
    document.querySelector('.nav-btn[data-target="tab-student-attendance"]').addEventListener("click", loadStudentDashboard);
}

// ============================================================================
// STUDENT PORTAL LOADER & ACTIONS
// ============================================================================

async function loadStudentDashboard() {
    const res = await apiRequest("/api/student/dashboard", "GET");
    if (!res || !res.data) {
        return;
    }
    const d = res.data;
    const placement = d.placement;
    const attSummary = d.attendance_summary || {};

    document.getElementById("stu-stat-class").textContent = placement ? placement.ClassName + " (Gr " + placement.GradeLevel + ")" : "Unassigned";
    document.getElementById("stu-stat-year").textContent = placement ? placement.YearName : "-";
    document.getElementById("stu-stat-homeroom").textContent = placement ? placement.HomeroomTeacherName : "-";
    document.getElementById("stu-stat-attendance").textContent = (attSummary.attendance_pct !== undefined ? attSummary.attendance_pct : 100) + "%";

    // Subjects
    const subjectsBody = document.getElementById("student-subjects-body");
    const subjects = d.subjects || [];
    let subjHtml = "";
    for (let i = 0; i < subjects.length; i++) {
        const s = subjects[i];
        subjHtml += "<tr>";
        subjHtml += "<td><code>" + escapeHtml(s.SubjectID) + "</code></td>";
        subjHtml += "<td><strong>" + escapeHtml(s.SubjectName) + "</strong></td>";
        subjHtml += "<td>" + renderBadge(s.IsCore ? "Core" : "Elective") + "</td>";
        subjHtml += "<td>" + escapeHtml(s.TeacherName) + "</td>";
        subjHtml += "</tr>";
    }
    subjectsBody.innerHTML = subjHtml || '<tr><td colspan="4" class="muted-text">No subjects enrolled.</td></tr>';

    // Attendance log
    renderStudentAttendance(d);

    const attBody = document.getElementById("student-attendance-body");
    const logs = d.attendance_logs || [];
    let attHtml = "";
    for (let i = 0; i < logs.length; i++) {
        attHtml += "<tr><td>" + escapeHtml(logs[i].DateAttended) + "</td><td>" + renderBadge(logs[i].Status) + "</td></tr>";
    }
    attBody.innerHTML = attHtml || '<tr><td colspan="2" class="muted-text">No attendance records yet.</td></tr>';

    // Semester grades
    const sgBody = document.getElementById("student-semester-grades-body");
    const semesterGrades = d.semester_grades || [];
    let sgHtml = "";
    for (let i = 0; i < semesterGrades.length; i++) {
        const sg = semesterGrades[i];
        sgHtml += "<tr>";
        sgHtml += "<td>" + escapeHtml(sg.Semester) + "</td>";
        sgHtml += "<td><strong>" + escapeHtml(sg.SubjectName) + "</strong></td>";
        sgHtml += "<td><strong>" + Number(sg.FinalScore).toFixed(2) + "%</strong></td>";
        sgHtml += '<td><span class="badge badge-blue">' + escapeHtml(sg.LetterGrade) + "</span></td>";
        sgHtml += "<td>" + renderBadge(sg.IsFinalized ? "Finalized" : "In Progress") + "</td>";
        sgHtml += "</tr>";
    }
    sgBody.innerHTML = sgHtml || '<tr><td colspan="5" class="muted-text">No semester grades recorded yet.</td></tr>';

    // Assessments & coursework submission dropdown
    const assessBody = document.getElementById("student-assessments-body");
    const subSelect = document.getElementById("sub-assessment-select");
    const assessments = d.assessments || [];
    cachedStudentAssessments = assessments;
    let assessHtml = "";
    let subOpts = "";

    for (let i = 0; i < assessments.length; i++) {
        const a = assessments[i];
        const scoreCell = (a.Score !== null && a.Score !== undefined)
            ? Number(a.Score).toFixed(2) + " / " + Number(a.MaxScore).toFixed(0)
            : '<span class="muted-text">Pending</span>';
        const subCell = a.FilePath ? escapeHtml(a.FilePath) : '<span class="muted-text">None</span>';

        assessHtml += "<tr>";
        assessHtml += "<td>" + escapeHtml(a.AssessmentID) + "</td>";
        assessHtml += "<td>" + escapeHtml(a.Semester) + "</td>";
        assessHtml += "<td>" + escapeHtml(a.SubjectName) + "</td>";
        assessHtml += '<td><button type="button" class="link-btn" data-action="view-assessment" data-id="' + a.AssessmentID + '">' + escapeHtml(a.Title) + "</button></td>";
        assessHtml += "<td>" + escapeHtml(a.Type) + "</td>";
        assessHtml += "<td>" + Number(a.Weight).toFixed(0) + "%</td>";
        assessHtml += "<td>" + Number(a.MaxScore).toFixed(2) + "</td>";
        assessHtml += "<td>" + escapeHtml(a.DateDue || "No due date") + "</td>";
        assessHtml += '<td class="assessment-description">' + escapeHtml(a.Description || "No instructions added.") + "</td>";
        assessHtml += "<td>" + subCell + "</td>";
        assessHtml += "<td>" + escapeHtml(a.SubmittedAt || "-") + "</td>";
        assessHtml += "<td>" + renderBadge(a.SubmissionStatus || "Not submitted") + "</td>";
        assessHtml += "<td>" + scoreCell + "</td>";
        assessHtml += "<td>" + escapeHtml(a.Feedback || "-") + "</td>";
        assessHtml += "<td>" + escapeHtml(a.DateGraded || "-") + "</td>";
        assessHtml += "<td>" + renderBadge(a.IsFinalized ? "Finalized" : "Open") + "</td>";
        assessHtml += "</tr>";

        if (!a.IsFinalized) {
            subOpts += '<option value="' + a.AssessmentID + '">' + escapeHtml(a.Semester) + " - " + escapeHtml(a.SubjectName) + ": " + escapeHtml(a.Title) + "</option>";
        }
    }
    assessBody.innerHTML = assessHtml || '<tr><td colspan="16" class="muted-text">No assessments assigned yet.</td></tr>';
    subSelect.innerHTML = subOpts || '<option value="">No open assessments available</option>';
    prefillStudentSubmissionPath();
}

function prefillStudentSubmissionPath() {
    const subSelect = document.getElementById("sub-assessment-select");
    const fileInput = document.getElementById("sub-file-path");
    if (!subSelect || !fileInput) {
        return;
    }
    const selectedId = subSelect.value;
    for (let i = 0; i < cachedStudentAssessments.length; i++) {
        if (String(cachedStudentAssessments[i].AssessmentID) === String(selectedId)) {
            fileInput.value = cachedStudentAssessments[i].FilePath || "";
            return;
        }
    }
    fileInput.value = "";
}

function initStudentDashboard() {
    initTimetable();
    loadStudentDashboard();

    const subSelect = document.getElementById("sub-assessment-select");
    if (subSelect) {
        subSelect.addEventListener("change", prefillStudentSubmissionPath);
    }

    document.addEventListener("click", function(event) {
        const btn = event.target.closest('[data-action="view-assessment"]');
        if (btn) showStudentAssessment(btn.getAttribute("data-id"));
    });
    setupCheckin();

    const subForm = document.getElementById("student-submission-form");
    subForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const assessmentId = document.getElementById("sub-assessment-select").value;
        if (!assessmentId) {
            showToast("No open assessment selected.", "error");
            return;
        }
        const res = await apiRequest("/api/submissions", "POST", {
            assessment_id: assessmentId,
            file_path: document.getElementById("sub-file-path").value.trim()
        });
        if (res) {
            subForm.reset();
            await loadStudentDashboard();
        }
    });
}

// ============================================================================
// GUARDIAN / PARENT PORTAL LOADERS & INSTANT CHILD SWITCHER
// ============================================================================

async function loadGuardianChildData(studentNumber) {
    if (!studentNumber) {
        return;
    }

    // Update active state on child pills and dropdown
    const pills = document.querySelectorAll(".child-pill-btn");
    for (let i = 0; i < pills.length; i++) {
        if (pills[i].getAttribute("data-student") === studentNumber) {
            pills[i].classList.add("active");
        } else {
            pills[i].classList.remove("active");
        }
    }
    const selectEl = document.getElementById("parent-child-select");
    if (selectEl) {
        selectEl.value = studentNumber;
    }

    document.dispatchEvent(new CustomEvent("childchange", { detail: studentNumber }));

    const res = await apiRequest("/api/guardian/child/" + encodeURIComponent(studentNumber), "GET");
    if (!res || !res.data) {
        return;
    }
    const d = res.data;
    const stu = d.student;
    const placement = d.placement;
    const attSummary = d.attendance_summary || {};

    document.getElementById("par-stat-name").textContent = stu.FirstName + " " + stu.LastName;
    document.getElementById("par-stat-class").textContent = placement ? placement.ClassName + " (Gr " + placement.GradeLevel + ")" : "Unassigned";
    document.getElementById("par-stat-homeroom").textContent = placement ? placement.HomeroomTeacherName : "-";
    document.getElementById("par-stat-attendance").textContent = (attSummary.attendance_pct !== undefined ? attSummary.attendance_pct : 100) + "%";

    document.getElementById("parent-report-s1-link").setAttribute("href", "/report-card/" + encodeURIComponent(stu.StudentNumber) + "?semester=S1");
    document.getElementById("parent-report-s2-link").setAttribute("href", "/report-card/" + encodeURIComponent(stu.StudentNumber) + "?semester=S2");

    // Subjects
    const subjBody = document.getElementById("parent-subjects-body");
    const subjects = d.subjects || [];
    let subjHtml = "";
    for (let i = 0; i < subjects.length; i++) {
        const s = subjects[i];
        subjHtml += "<tr>";
        subjHtml += "<td><strong>" + escapeHtml(s.SubjectName) + "</strong></td>";
        subjHtml += "<td>" + renderBadge(s.IsCore ? "Core" : "Elective") + "</td>";
        subjHtml += "<td>" + escapeHtml(s.TeacherName) + "</td>";
        subjHtml += "</tr>";
    }
    subjBody.innerHTML = subjHtml || '<tr><td colspan="3" class="muted-text">No subjects enrolled.</td></tr>';

    // Attendance
    const attBody = document.getElementById("parent-attendance-body");
    const logs = d.attendance_logs || [];
    let attHtml = "";
    for (let i = 0; i < logs.length; i++) {
        attHtml += "<tr><td>" + escapeHtml(logs[i].DateAttended) + "</td><td>" + renderBadge(logs[i].Status) + "</td></tr>";
    }
    attBody.innerHTML = attHtml || '<tr><td colspan="2" class="muted-text">No attendance logs yet.</td></tr>';

    // Semester grades
    const sgBody = document.getElementById("parent-semester-grades-body");
    const sgs = d.semester_grades || [];
    let sgHtml = "";
    for (let i = 0; i < sgs.length; i++) {
        const sg = sgs[i];
        sgHtml += "<tr>";
        sgHtml += "<td>" + escapeHtml(sg.Semester) + "</td>";
        sgHtml += "<td><strong>" + escapeHtml(sg.SubjectName) + "</strong></td>";
        sgHtml += "<td><strong>" + Number(sg.FinalScore).toFixed(2) + "%</strong></td>";
        sgHtml += '<td><span class="badge badge-blue">' + escapeHtml(sg.LetterGrade) + "</span></td>";
        sgHtml += "<td>" + renderBadge(sg.IsFinalized ? "Finalized" : "In Progress") + "</td>";
        sgHtml += "</tr>";
    }
    sgBody.innerHTML = sgHtml || '<tr><td colspan="5" class="muted-text">No semester grades available yet.</td></tr>';

    // Assessments
    const assessBody = document.getElementById("parent-assessments-body");
    const assessments = d.assessments || [];
    let assessHtml = "";
    for (let i = 0; i < assessments.length; i++) {
        const a = assessments[i];
        const scoreCell = (a.Score !== null && a.Score !== undefined)
            ? Number(a.Score).toFixed(2) + " / " + Number(a.MaxScore).toFixed(0)
            : '<span class="muted-text">Pending</span>';
        assessHtml += "<tr>";
        assessHtml += "<td>" + escapeHtml(a.Semester) + "</td>";
        assessHtml += "<td>" + escapeHtml(a.SubjectName) + "</td>";
        assessHtml += "<td><strong>" + escapeHtml(a.Title) + "</strong></td>";
        assessHtml += "<td>" + Number(a.Weight).toFixed(0) + "%</td>";
        assessHtml += "<td>" + scoreCell + "</td>";
        assessHtml += "<td>" + escapeHtml(a.Feedback || "-") + "</td>";
        assessHtml += "</tr>";
    }
    assessBody.innerHTML = assessHtml || '<tr><td colspan="6" class="muted-text">No assessments found.</td></tr>';

    // Tuition & Payments
    const tuiBody = document.getElementById("parent-tuition-body");
    const invoices = d.tuition || [];
    let tuiHtml = "";
    for (let i = 0; i < invoices.length; i++) {
        const inv = invoices[i];
        tuiHtml += "<tr>";
        tuiHtml += "<td><strong>" + escapeHtml(inv.BillingPeriod) + "</strong></td>";
        tuiHtml += "<td>" + escapeHtml(inv.ClassName) + "</td>";
        tuiHtml += "<td>$" + Number(inv.AmountDue).toFixed(2) + "</td>";
        tuiHtml += "<td>$" + Number(inv.TotalPaid).toFixed(2) + "</td>";
        tuiHtml += "<td><strong>$" + Number(inv.RemainingBalance).toFixed(2) + "</strong></td>";
        tuiHtml += "<td>" + escapeHtml(inv.DateDue) + "</td>";
        tuiHtml += "<td>" + renderBadge(inv.Status) + "</td>";
        tuiHtml += "</tr>";
    }
    tuiBody.innerHTML = tuiHtml || '<tr><td colspan="7" class="muted-text">No tuition invoices issued.</td></tr>';

    const invoiceSelect = document.getElementById("parent-payment-invoice");
    const amountInput = document.getElementById("parent-payment-amount");
    const openInvoices = invoices.filter(inv => Number(inv.RemainingBalance) > 0);
    invoiceSelect.innerHTML = openInvoices.map(inv =>
        '<option value="' + escapeHtml(inv.TuitionID) + '" data-balance="' + Number(inv.RemainingBalance).toFixed(2) + '">' +
        escapeHtml(inv.BillingPeriod) + " — " + escapeHtml(inv.ClassName) + " (Balance $" + Number(inv.RemainingBalance).toFixed(2) + ")</option>"
    ).join("") || '<option value="">No outstanding invoices</option>';
    invoiceSelect.disabled = openInvoices.length === 0;
    amountInput.disabled = openInvoices.length === 0;
    document.getElementById("parent-payment-submit").disabled = openInvoices.length === 0;
    if (openInvoices.length > 0) amountInput.value = Number(openInvoices[0].RemainingBalance).toFixed(2);
    else amountInput.value = "";

    const payBody = document.getElementById("parent-payments-body");
    const payments = d.payments || [];
    let payHtml = "";
    for (let i = 0; i < payments.length; i++) {
        const p = payments[i];
        payHtml += "<tr>";
        payHtml += "<td>" + escapeHtml(p.DatePaid) + "</td>";
        payHtml += "<td>" + escapeHtml(p.BillingPeriod) + "</td>";
        payHtml += "<td>" + escapeHtml(p.GuardianName) + "</td>";
        payHtml += "<td>" + escapeHtml(p.Method || "-") + "</td>";
        payHtml += "<td><strong>$" + Number(p.AmountPaid).toFixed(2) + "</strong></td>";
        payHtml += "</tr>";
    }
    payBody.innerHTML = payHtml || '<tr><td colspan="5" class="muted-text">No payments recorded yet.</td></tr>';
}

async function loadGuardianChildren() {
    const res = await apiRequest("/api/guardian/children", "GET");
    if (!res) {
        return;
    }
    const children = res.data || [];
    const pillsContainer = document.getElementById("parent-child-pills");
    const selectEl = document.getElementById("parent-child-select");

    if (children.length === 0) {
        pillsContainer.innerHTML = '<span class="muted-text">No linked children found.</span>';
        return;
    }

    let pillsHtml = "";
    let selectHtml = "";
    for (let i = 0; i < children.length; i++) {
        const c = children[i];
        const activeClass = i === 0 ? " active" : "";
        pillsHtml += '<button type="button" class="child-pill-btn' + activeClass + '" data-student="' + escapeHtml(c.StudentNumber) + '">';
        pillsHtml += escapeHtml(c.FullName) + " (" + escapeHtml(c.ClassName || "No Class") + ")";
        pillsHtml += "</button>";

        selectHtml += '<option value="' + escapeHtml(c.StudentNumber) + '">' + escapeHtml(c.FullName) + " (" + escapeHtml(c.StudentNumber) + ")</option>";
    }
    pillsContainer.innerHTML = pillsHtml;
    selectEl.innerHTML = selectHtml;

    await loadGuardianChildData(children[0].StudentNumber);
}

function initParentDashboard() {
    initTimetable();
    loadGuardianChildren();

    const selectEl = document.getElementById("parent-child-select");
    selectEl.addEventListener("change", function() {
        loadGuardianChildData(this.value);
    });

    const pillsContainer = document.getElementById("parent-child-pills");
    pillsContainer.addEventListener("click", function(event) {
        const pillBtn = event.target.closest(".child-pill-btn");
        if (pillBtn) {
            const stuNum = pillBtn.getAttribute("data-student");
            loadGuardianChildData(stuNum);
        }
    });

    const invoiceSelect = document.getElementById("parent-payment-invoice");
    const amountInput = document.getElementById("parent-payment-amount");
    invoiceSelect.addEventListener("change", function() {
        const option = this.options[this.selectedIndex];
        amountInput.value = option && option.dataset.balance ? option.dataset.balance : "";
    });
    document.getElementById("parent-payment-form").addEventListener("submit", async function(event) {
        event.preventDefault();
        const tuitionId = invoiceSelect.value;
        if (!tuitionId) return;
        const res = await apiRequest("/api/guardian/payments", "POST", {
            tuition_id: tuitionId,
            amount_paid: amountInput.value,
            method: document.getElementById("parent-payment-method").value
        });
        if (res) await loadGuardianChildData(document.getElementById("parent-child-select").value);
    });
}

// ============================================================================
// REPORT CARD PAGE
// ============================================================================

function initReportCardPage() {
    const printBtn = document.getElementById("print-report-btn");
    if (printBtn) {
        printBtn.addEventListener("click", function() {
            window.print();
        });
    }
}

// ============================================================================
// ENTRY POINT
// ============================================================================

const TT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function ttIso(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function ttParse(text) { return new Date(text + "T00:00:00"); }
function ttAdd(d, days) { const x = new Date(d); x.setDate(x.getDate() + days); return x; }
function ttMonday(d) { return ttAdd(d, -((d.getDay() + 6) % 7)); }
function ttMinutes(t) { return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); }
function ttTone(id) {
    let h = 0;
    for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 997;
    return "tt-tone-" + (h % 8);
}
function ttLabel(d, options) { return d.toLocaleDateString("en-GB", options); }

/* Puts overlapping lessons of one day side by side. */
function ttLanes(lessons) {
    let ends = [], group = [], groupEnd = 0, most = 1;
    const close = () => { group.forEach(l => l.lanes = ends.length); most = Math.max(most, ends.length); ends = []; group = []; };
    lessons.forEach(l => {
        if (ttMinutes(l.start) >= groupEnd) close();
        let lane = ends.findIndex(end => end <= ttMinutes(l.start));
        if (lane < 0) lane = ends.length;
        ends[lane] = ttMinutes(l.end);
        groupEnd = Math.max(groupEnd, ends[lane]);
        l.lane = lane;
        group.push(l);
    });
    close();
    return most;
}

async function initTimetable() {
    const board = document.getElementById("timetable-board");
    if (!board) return;
    const $ = id => document.getElementById(id);
    const role = document.body.getAttribute("data-role");
    const classSelect = $("timetable-class");
    const form = $("timetable-form");
    const dayInput = $("stu-timetable-date");
    let anchor = new Date(), child = "", lessons = [], teachings = [], editing = null, sequence = 0;

    async function fetchRange(from, to) {
        const q = new URLSearchParams({ from: ttIso(from), to: ttIso(to) });
        if (classSelect && classSelect.value) q.set("class_id", classSelect.value);
        if (child) q.set("student", child);
        const response = await apiRequest("/api/timetable?" + q, "GET");
        return response ? response.data : null;
    }

    function range() {
        if ($("tt-view").value === "week") return [ttMonday(anchor), ttAdd(ttMonday(anchor), 6)];
        const first = ttMonday(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
        const last = ttAdd(ttMonday(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)), 6);
        return [first, last];
    }

    async function refresh() {
        if (role === "Guardian" && !child) return;
        const mine = ++sequence;
        const [from, to] = range();
        const data = await fetchRange(from, to);
        if (!data || mine !== sequence) return;
        lessons = data.lessons;
        if (data.classes) {
            const prior = classSelect.value;
            classSelect.innerHTML = '<option value="">All classes</option>' + data.classes.map(c => '<option value="' + c.id + '">' + escapeHtml(c.name) + "</option>").join("");
            classSelect.value = prior;
        }
        if (form && data.teachings) {
            const select = $("tt-teaching"), prior = select.value;
            teachings = data.teachings;
            select.innerHTML = teachings.filter(t => t.year_end >= todayDateString() || (editing && editing.teaching_id === t.id))
                .map(t => '<option value="' + t.id + '">' + escapeHtml(t.label) + "</option>").join("");
            if (editing) select.value = editing.teaching_id;
            else if (prior) select.value = prior;
        }
        render(from, to);
        showNow();
        showDay();
    }

    function card(l, style) {
        const tag = role === "Admin" ? "button" : "div";
        const tip = [l.subject, l.start + "–" + l.end, l.class_name, l.teacher, l.room || ""].join("\n");
        return "<" + tag + (tag === "button" ? ' type="button"' : "") + ' class="tt-lesson ' + ttTone(l.subject_id) + '" data-lesson="' + l.id + '" title="' + escapeHtml(tip) + '"' + (style ? ' style="' + style + '"' : "") + ">" +
            "<strong>" + escapeHtml(l.subject) + "</strong><span>" + l.start + "–" + l.end + "</span>" +
            (style ? "<span>" + escapeHtml(l.class_name) + "</span><span>" + escapeHtml(l.teacher) + "</span><span>" + escapeHtml(l.room || "") + "</span>" : "") +
            "</" + tag + ">";
    }

    function dayButton(d, text) {
        const today = ttIso(d) === todayDateString() ? " tt-is-today" : "";
        return '<button type="button" class="tt-date' + today + '" data-day="' + ttIso(d) + '">' + text + "</button>";
    }

    function renderWeek(from) {
        const first = Math.floor(Math.min(420, ...lessons.map(l => ttMinutes(l.start))) / 60);
        const last = Math.ceil(Math.max(960, ...lessons.map(l => ttMinutes(l.end))) / 60);
        const hour = 80, height = (last - first) * hour;
        let widths = "52px", heads = "<div></div>", body = '<div class="tt-hours" style="height:' + height + 'px">';
        for (let h = first; h < last; h++) body += '<span style="top:' + (h - first) * hour + 'px">' + String(h).padStart(2, "0") + ":00</span>";
        body += "</div>";
        for (let i = 0; i < 7; i++) {
            const d = ttAdd(from, i);
            const items = lessons.filter(l => l.date === ttIso(d));
            const lanes = ttLanes(items);
            widths += " minmax(" + Math.max(70, lanes * 72) + "px, " + lanes + "fr)";
            heads += dayButton(d, TT_DAYS[i] + " " + d.getDate());
            body += '<div class="tt-column" style="height:' + height + 'px">' + items.map(l => card(l,
                "top:" + (ttMinutes(l.start) - first * 60) * hour / 60 + "px;height:" + ((ttMinutes(l.end) - ttMinutes(l.start)) * hour / 60 - 2) + "px;" +
                "left:" + l.lane * 100 / l.lanes + "%;width:" + 100 / l.lanes + "%")).join("") + "</div>";
        }
        return '<div class="tt-week" style="grid-template-columns:' + widths + '">' + heads + body + "</div>";
    }

    function renderMonth(from, to) {
        let html = '<div class="tt-month">' + TT_DAYS.map(n => "<b>" + n + "</b>").join("");
        for (let d = from; d <= to; d = ttAdd(d, 1)) {
            const items = lessons.filter(l => l.date === ttIso(d));
            html += '<div class="tt-cell' + (d.getMonth() === anchor.getMonth() ? "" : " tt-outside") + '">' + dayButton(d, d.getDate()) +
                items.slice(0, 4).map(l => card(l)).join("") +
                (items.length > 4 ? '<button type="button" class="tt-date" data-day="' + ttIso(d) + '">+' + (items.length - 4) + " more</button>" : "") + "</div>";
        }
        return html + "</div>";
    }

    function render(from, to) {
        const week = $("tt-view").value === "week";
        $("tt-range").textContent = week
            ? ttLabel(from, { day: "numeric", month: "short" }) + " – " + ttLabel(to, { day: "numeric", month: "short", year: "numeric" })
            : ttLabel(anchor, { month: "long", year: "numeric" });
        $("tt-jump").value = ttIso(anchor);
        const subjects = new Map(lessons.map(l => [l.subject_id, l.subject]));
        $("timetable-legend").innerHTML = subjects.size
            ? [...subjects].map(([id, name]) => '<span class="' + ttTone(id) + '">' + escapeHtml(name) + "</span>").join("")
            : '<em class="muted-text">No lessons in this ' + (week ? "week" : "month") + ".</em>";
        board.innerHTML = week ? renderWeek(from) : renderMonth(from, to);
    }

    async function showNow() {
        const now = new Date();
        const data = await fetchRange(now, ttAdd(now, 13));
        if (!data) return;
        const today = ttIso(now), minute = now.getHours() * 60 + now.getMinutes();
        const current = data.lessons.filter(l => l.date === today && ttMinutes(l.start) <= minute && ttMinutes(l.end) > minute);
        const next = data.lessons.find(l => l.date > today || ttMinutes(l.start) > minute);
        const name = l => l.subject + " (" + l.class_name + ")";
        $("timetable-now").textContent = current.length
            ? "Now: " + (current.length > 1 ? current.length + " lessons in progress" : name(current[0]) + " until " + current[0].end)
            : next ? "Next: " + name(next) + ", " + ttLabel(ttParse(next.date), { weekday: "short", day: "numeric", month: "short" }) + " at " + next.start
                : "No lessons in the next 14 days.";
    }

    async function showDay() {
        if (!dayInput || !dayInput.value) return;
        const data = await fetchRange(ttParse(dayInput.value), ttParse(dayInput.value));
        if (!data) return;
        $("student-day-list").innerHTML = data.lessons.map(l => "<p><strong>" + l.start + "–" + l.end + "</strong> " + escapeHtml(l.subject) + ", " + escapeHtml(l.teacher) + (l.room ? ", " + escapeHtml(l.room) : "") + "</p>").join("") ||
            '<p class="muted-text">No classes on this day.</p>';
    }

    function setEditing(lesson) {
        editing = lesson;
        $("tt-form-title").textContent = lesson ? "Edit lesson" : "Add a lesson";
        $("tt-submit").textContent = lesson ? "Save changes" : "Add lesson";
        $("tt-delete").hidden = $("tt-cancel").hidden = $("tt-scope-group").hidden = !lesson;
        $("tt-repeat-group").hidden = Boolean(lesson);
        $("tt-scope").value = "one";
        if (!lesson) { form.reset(); return; }
        for (const [field, key] of [["tt-date", "date"], ["tt-start", "start"], ["tt-end", "end"], ["tt-room", "room"]]) $(field).value = lesson[key] || "";
        const select = $("tt-teaching"), t = teachings.find(x => x.id === lesson.teaching_id);
        if (t && ![...select.options].some(o => Number(o.value) === t.id)) select.add(new Option(t.label, t.id));
        select.value = lesson.teaching_id;
        form.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    board.addEventListener("click", event => {
        const day = event.target.closest("[data-day]");
        if (day) {
            anchor = ttParse(day.dataset.day);
            $("tt-view").value = "week";
            if (form && !editing) $("tt-date").value = day.dataset.day;
            refresh();
            return;
        }
        const item = event.target.closest("[data-lesson]");
        if (item && form) setEditing(lessons.find(l => String(l.id) === item.dataset.lesson));
    });
    const step = direction => {
        anchor = $("tt-view").value === "week" ? ttAdd(anchor, 7 * direction) : new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1);
        refresh();
    };
    $("tt-prev").addEventListener("click", () => step(-1));
    $("tt-next").addEventListener("click", () => step(1));
    $("tt-today").addEventListener("click", () => { anchor = new Date(); refresh(); });
    $("tt-jump").addEventListener("change", event => { if (event.target.value) { anchor = ttParse(event.target.value); refresh(); } });
    $("tt-view").addEventListener("change", refresh);
    $("timetable-print").addEventListener("click", () => window.print());
    if (classSelect) classSelect.addEventListener("change", refresh);
    if (dayInput) { dayInput.value = todayDateString(); dayInput.addEventListener("change", showDay); }
    document.addEventListener("childchange", event => { child = event.detail; refresh(); });
    document.querySelector('.nav-btn[data-target="tab-timetable"]').addEventListener("click", refresh);

    if (form) {
        $("tt-date").value = todayDateString();
        $("tt-cancel").addEventListener("click", () => setEditing(null));
        form.addEventListener("submit", async event => {
            event.preventDefault();
            const body = {
                teaching_id: $("tt-teaching").value, date: $("tt-date").value, start: $("tt-start").value,
                end: $("tt-end").value, room: $("tt-room").value
            };
            if (editing) body.scope = $("tt-scope").value;
            else body.repeat_until = $("tt-repeat").value;
            const result = await apiRequest("/api/timetable" + (editing ? "/" + editing.id : ""), editing ? "PUT" : "POST", body);
            if (!result) return;
            anchor = ttParse(body.date);
            if (editing) setEditing(null);
            refresh();
        });
        $("tt-delete").addEventListener("click", async () => {
            const scope = $("tt-scope").value;
            if (!window.confirm("Delete " + $("tt-scope").selectedOptions[0].text.toLowerCase() + "?")) return;
            if (await apiRequest("/api/timetable/" + editing.id + "?scope=" + scope, "DELETE")) { setEditing(null); refresh(); }
        });
    }
    await refresh();
}

document.addEventListener("click", function(event) {
    const btn = event.target.closest(".att-fill-btn");
    if (!btn) return;
    btn.closest("form").querySelectorAll(".att-status-select").forEach(select => {
        if (!select.value) select.value = "Present";
    });
});

document.addEventListener("DOMContentLoaded", function() {
    setupSidebarTabs();
    setupLogoutButton();

    const pageRole = document.body.getAttribute("data-role");
    if (pageRole === "Login") {
        initLoginPage();
    } else if (pageRole === "Admin") {
        initAdminDashboard();
    } else if (pageRole === "Teacher") {
        initTeacherDashboard();
    } else if (pageRole === "Student") {
        initStudentDashboard();
    } else if (pageRole === "Guardian") {
        initParentDashboard();
    } else if (pageRole === "ReportCard") {
        initReportCardPage();
    }
});
