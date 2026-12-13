let csrfToken = null;
let currentUser = null;
const state = { catalog: null, entries: [], previewEntries: null, alternatives: [], selectedSection: "all", savedSchedules: [], activeScheduleId: null, expandedScheduleId: null, resourceType: "sections", editingResourceId: null, pendingImportCsv: null, pendingImportType: null };
const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const $ = selector => document.querySelector(selector);

const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

async function request(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { "Content-Type": "application/json", ...options.headers };
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && csrfToken && !url.endsWith("/login")) {
    headers["X-CSRF-Token"] = csrfToken;
  }
  const response = await fetch(url, { ...options, method, credentials: "same-origin", headers });
  const data = response.status === 204 ? null : await response.json();
  if (!response.ok) throw new Error(data?.error || "The request could not be completed.");
  return data;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 2600);
}

function getById(items, id) {
  return items.find(item => item.id === id);
}

function renderSummary() {
  const { catalog, entries } = state;
  $("#scheduledCount").textContent = entries.length;
  $("#sectionCount").textContent = catalog.sections.length;
  $("#facultyCount").textContent = catalog.faculty.length;
  $("#roomCount").textContent = catalog.rooms.length;
  $("#scheduleMeta").textContent = entries.length
    ? `${entries.length} sessions placed across ${days.length} instructional days.`
    : "No sessions have been scheduled yet.";
  $("#sectionFilter").innerHTML = '<option value="all">All sections</option>' +
    catalog.sections.map(section => `<option value="${escapeHtml(section.id)}">${escapeHtml(section.name)}</option>`).join("");
  $("#timetableLegend").innerHTML = catalog.sections.map((section, index) =>
    `<span class="legend-item"><span class="legend-swatch" style="background:${index ? "#8c78d8" : "#7895f6"}"></span>${escapeHtml(section.name)}</span>`
  ).join("") + '<span class="legend-item"><span class="legend-swatch" style="background:#38a982"></span>Lab session</span>';
  renderResources();
  renderAcademicResources();
  if (currentUser?.role === "ADMIN" && $("#availability")) renderAvailabilityEditors();
}

function renderTimetable() {
  const { catalog } = state;
  const slots = catalog.slots.filter(slot => !slot.isBreak);
  const selected = state.selectedSection;
  const visibleEntries = state.previewEntries || state.entries;
  const rows = slots.map(slot => {
    const cells = days.map(day => {
      const classes = visibleEntries.filter(entry => entry.day === day && entry.slotId === slot.id &&
        (selected === "all" || entry.sectionId === selected));
      if (!classes.length) return '<td class="empty-cell"></td>';
      return `<td>${classes.map(entry => {
        const section = getById(catalog.sections, entry.sectionId);
        const subject = getById(catalog.subjects, entry.subjectId);
        const room = getById(catalog.rooms, entry.roomId);
        const faculty = getById(catalog.faculty, entry.facultyId);
        const isLab = room?.type === "LAB";
        return `<article class="class-card ${entry.sectionId === "CSE-B" ? "section-b" : ""} ${isLab ? "lab" : ""}" title="${escapeHtml(faculty?.name || "")} · ${escapeHtml(room?.name || "")}">
          <strong>${escapeHtml(subject?.name || entry.subjectId)}</strong>
          <small>${escapeHtml(section?.name || entry.sectionId)} · ${escapeHtml(room?.id || entry.roomId)}</small>
        </article>`;
      }).join("")}</td>`;
    }).join("");
    return `<tr><td>${escapeHtml(slot.label)}</td>${cells}</tr>`;
  }).join("");
  $("#timetableBody").innerHTML = rows || '<tr><td colspan="6" class="loading-cell">No timetable entries to display.</td></tr>';
}

function renderResources() {
  const { catalog, entries } = state;
  const resources = [
    ...catalog.rooms.map(room => ({
      name: room.name,
      meta: `${room.type === "LAB" ? "Lab" : "Classroom"} · ${room.capacity} seats`,
      used: entries.filter(entry => entry.roomId === room.id).length
    })),
    ...catalog.faculty.map(faculty => ({
      name: faculty.name,
      meta: "Faculty member",
      used: entries.filter(entry => entry.facultyId === faculty.id).length
    }))
  ];
  const max = Math.max(1, ...resources.map(item => item.used));
  $("#resourceTotal").textContent = resources.length;
  $("#resourceList").innerHTML = resources.map(item => `
    <div class="resource-row">
      <span class="resource-name">${escapeHtml(item.name)}</span>
      <span class="resource-meta">${item.used} sessions</span>
      <div class="resource-bar"><span style="width:${Math.round(item.used / max * 100)}%"></span></div>
    </div>`
  ).join("");
}


const resourceLabels = {
  sections: "section",
  faculty: "faculty member",
  rooms: "room",
  subjects: "subject",
  requirements: "teaching requirement"
};

function renderAvailabilityGrid(container, kind, selectedItems) {
  const slots = state.catalog.slots.filter(slot => !slot.isBreak);
  const selected = new Set(selectedItems.map(item => item.day + ":" + item.slotId));
  const reasonBySlot = new Map(selectedItems.map(item => [item.day + ":" + item.slotId, item.reason || ""]));
  const header = days.map(day => `<th scope="col">${escapeHtml(day.slice(0, 3))}</th>`).join("");
  const rows = slots.map(slot => `<tr><th scope="row">${escapeHtml(slot.label)}</th>${days.map(day => {
    const key = day + ":" + slot.id;
    return `<td><label class="availability-cell" title="${escapeHtml(day + " · " + slot.label)}"><input type="checkbox" data-availability-day="${escapeHtml(day)}" data-availability-slot="${escapeHtml(slot.id)}" ${selected.has(key) ? "checked" : ""}><span class="sr-only">${escapeHtml(day + " " + slot.label)}</span></label></td>`;
  }).join("")}</tr>`).join("");
  $(container).innerHTML = `<table class="availability-grid"><thead><tr><th scope="col">TIME</th>${header}</tr></thead><tbody>${rows}</tbody></table>`;
}

function renderAvailabilityEditors() {
  const faculty = state.catalog.faculty;
  const sections = state.catalog.sections;
  const facultySelect = $("#availabilityFaculty");
  const sectionSelect = $("#availabilitySection");
  const previousFaculty = facultySelect.value;
  const previousSection = sectionSelect.value;
  facultySelect.innerHTML = faculty.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join("");
  sectionSelect.innerHTML = sections.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join("");
  if (faculty.some(item => item.id === previousFaculty)) facultySelect.value = previousFaculty;
  if (sections.some(item => item.id === previousSection)) sectionSelect.value = previousSection;
  const facultyId = facultySelect.value;
  const sectionId = sectionSelect.value;
  renderAvailabilityGrid("#facultyAvailabilityGrid", "faculty",
    (state.catalog.facultyUnavailableSlots || []).filter(item => item.facultyId === facultyId));
  const blocked = (state.catalog.sectionBlockedSlots || []).filter(item => item.sectionId === sectionId);
  renderAvailabilityGrid("#sectionBlockedGrid", "section", blocked);
  $("#sectionBlockReason").value = blocked.find(item => item.reason)?.reason || "";
  $("#saveFacultyAvailability").disabled = !facultyId;
  $("#saveSectionBlocks").disabled = !sectionId;
}

function selectedAvailabilitySlots(container, includeReason = false) {
  const reason = includeReason ? $("#sectionBlockReason").value.trim() : "";
  return [...$(container).querySelectorAll('input[type="checkbox"]:checked')].map(input => ({
    day: input.dataset.availabilityDay,
    slotId: input.dataset.availabilitySlot,
    ...(includeReason && reason ? { reason } : {})
  }));
}

async function saveAvailability(kind) {
  const isFaculty = kind === "faculty";
  const id = isFaculty ? $("#availabilityFaculty").value : $("#availabilitySection").value;
  const grid = isFaculty ? "#facultyAvailabilityGrid" : "#sectionBlockedGrid";
  const status = isFaculty ? "#facultyAvailabilityStatus" : "#sectionBlocksStatus";
  const button = isFaculty ? $("#saveFacultyAvailability") : $("#saveSectionBlocks");
  if (!id) return;
  const slots = selectedAvailabilitySlots(grid, !isFaculty);
  button.disabled = true;
  $(status).textContent = "Saving scheduling constraints…";
  try {
    const endpoint = isFaculty ? `/api/availability/faculty/${encodeURIComponent(id)}`
      : `/api/availability/sections/${encodeURIComponent(id)}`;
    await request(endpoint, { method: "PUT", body: JSON.stringify({ slots }) });
    await reloadAcademicCatalog();
    renderAvailabilityEditors();
    $(status).textContent = `Saved ${slots.length} protected period${slots.length === 1 ? "" : "s"}.`;
    showToast(isFaculty ? "Faculty availability updated." : "Section blocked periods updated.");
  } catch (error) {
    $(status).textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

const csvTemplateHeaders = {
  sections: "id,name,size",
  faculty: "id,name,maxSessionsPerWeek,qualifiedSubjectIds",
  rooms: "id,name,type,capacity",
  subjects: "id,name,roomType",
  requirements: "id,name,sectionId,subjectId,facultyId,sessionsPerWeek,roomType"
};

function clearCsvPreview(message = "Choose a resource type and CSV file to begin.") {
  state.pendingImportCsv = null;
  state.pendingImportType = null;
  $("#csvImportResult").textContent = message;
  $("#csvPreviewWrap").classList.add("hidden");
  $("#csvPreviewWrap").innerHTML = "";
  $("#commitCsvImport").classList.add("hidden");
  $("#commitCsvImport").disabled = true;
}

function downloadCsvTemplate() {
  const type = $("#csvImportType").value;
  const content = csvTemplateHeaders[type] + "\r\n";
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `instep-${type}-template.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

async function previewCsvImport() {
  const file = $("#csvImportFile").files[0];
  const type = $("#csvImportType").value;
  clearCsvPreview("Reading and validating CSV…");
  if (!file) {
    $("#csvImportResult").textContent = "Choose a CSV file first.";
    return;
  }
  if (!file.name.toLowerCase().endsWith(".csv") || file.size > 100_000) {
    $("#csvImportResult").textContent = "Choose a .csv file smaller than 100 KB.";
    return;
  }
  try {
    const csv = await file.text();
    const result = await request(`/api/catalog/${type}/import/preview`, {
      method: "POST", body: JSON.stringify({ csv })
    });
    if (result.errors.length) {
      $("#csvImportResult").innerHTML = `<strong>${result.errors.length} issue${result.errors.length === 1 ? "" : "s"} found</strong><ul>${result.errors.map(error => `<li>${escapeHtml(error)}</li>`).join("")}</ul>`;
      return;
    }
    state.pendingImportCsv = csv;
    state.pendingImportType = type;
    const columns = Object.keys(result.rows[0] || {});
    const previewRows = result.rows.slice(0, 8);
    $("#csvPreviewWrap").innerHTML = `<table class="csv-preview"><thead><tr>${columns.map(column => `<th>${escapeHtml(column)}</th>`).join("")}</tr></thead><tbody>${previewRows.map(row => `<tr>${columns.map(column => `<td>${escapeHtml(Array.isArray(row[column]) ? row[column].join(" | ") : row[column] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table>${result.rows.length > 8 ? `<p>Showing 8 of ${result.rows.length} rows.</p>` : ""}`;
    $("#csvPreviewWrap").classList.remove("hidden");
    $("#csvImportResult").textContent = `Validation passed. ${result.rows.length} records are ready to import. Existing IDs and invalid relationships were checked.`;
    $("#commitCsvImport").classList.remove("hidden");
    $("#commitCsvImport").disabled = false;
  } catch (error) {
    $("#csvImportResult").textContent = error.message;
  }
}

async function commitCsvImport() {
  if (!state.pendingImportCsv || state.pendingImportType !== $("#csvImportType").value) return;
  const button = $("#commitCsvImport");
  button.disabled = true;
  $("#csvImportResult").textContent = "Importing records in a single database transaction…";
  try {
    const result = await request(`/api/catalog/${state.pendingImportType}/import`, {
      method: "POST", body: JSON.stringify({ csv: state.pendingImportCsv })
    });
    clearCsvPreview(`${result.imported} ${result.type} records imported successfully.`);
    $("#csvImportFile").value = "";
    await reloadAcademicCatalog();
    showToast(`${result.imported} records imported.`);
  } catch (error) {
    $("#csvImportResult").textContent = error.message;
    button.disabled = false;
  }
}

function renderAcademicResources() {
  const type = state.resourceType;
  const items = state.catalog[type] || [];
  document.querySelectorAll("[data-resource-tab]").forEach(button => {
    button.classList.toggle("active", button.dataset.resourceTab === type);
    button.setAttribute("aria-selected", String(button.dataset.resourceTab === type));
  });
  $("#managedResourceList").innerHTML = items.length ? items.map(item => {
    const detail = type === "sections" ? `${item.size} students`
      : type === "faculty" ? `${(item.qualifiedSubjectIds || []).length} subject qualifications · max ${item.maxSessionsPerWeek ?? 18}/week`
        : type === "rooms" ? `${item.type === "LAB" ? "Laboratory" : "Classroom"} · ${item.capacity} seats`
          : type === "subjects" ? (item.roomType || "No room preference")
            : `${getById(state.catalog.sections, item.sectionId)?.name || item.sectionId} · ${item.sessionsPerWeek} sessions/week`;
    return `<article class="managed-resource-item">
      <div><strong>${escapeHtml(item.name || item.id)}</strong><small>${escapeHtml(item.id)} · ${escapeHtml(detail)}</small></div>
      ${currentUser?.role === "ADMIN" ? `<div class="managed-resource-actions">
        <button type="button" data-edit-resource="${escapeHtml(item.id)}">Edit</button>
        <button type="button" data-delete-resource="${escapeHtml(item.id)}">Delete</button>
      </div>` : ""}
    </article>`;
  }).join("") : '<p class="saved-empty">No records in this category.</p>';

  $("#managedResourceList").querySelectorAll("[data-edit-resource]").forEach(button => {
    button.addEventListener("click", () => editAcademicResource(button.dataset.editResource));
  });
  $("#managedResourceList").querySelectorAll("[data-delete-resource]").forEach(button => {
    button.addEventListener("click", () => removeAcademicResource(button.dataset.deleteResource));
  });
  renderResourceForm();
}

function fieldMarkup(label, name, value = "", options = null, attributes = "") {
  const field = options
    ? `<select name="${name}" ${attributes}>${options.map(option => `<option value="${escapeHtml(option.value)}" ${String(option.value) === String(value) ? "selected" : ""}>${escapeHtml(option.label)}</option>`).join("")}</select>`
    : `<input name="${name}" value="${escapeHtml(value)}" ${attributes}>`;
  return `<label>${label}${field}</label>`;
}

function renderResourceForm(record = null) {
  const type = state.resourceType;
  const idDisabled = state.editingResourceId ? "disabled" : "";
  let fields = fieldMarkup("Record ID", "id", record?.id || "", null, `required maxlength="40" ${idDisabled} placeholder="e.g. CSE-C"`);
  fields += fieldMarkup("Name", "name", record?.name || "", null, 'required maxlength="120" placeholder="Display name"');

  if (type === "sections") {
    fields += fieldMarkup("Student strength", "size", record?.size ?? 40, null, 'type="number" min="1" max="500" required');
  } else if (type === "rooms") {
    fields += fieldMarkup("Room type", "type", record?.type || "CLASSROOM", [
      { value: "CLASSROOM", label: "Classroom" }, { value: "LAB", label: "Laboratory" }
    ]);
    fields += fieldMarkup("Capacity", "capacity", record?.capacity ?? 40, null, 'type="number" min="1" max="1000" required');
  } else if (type === "subjects") {
    fields += fieldMarkup("Room requirement", "roomType", record?.roomType || "", [
      { value: "", label: "No preference" }, { value: "CLASSROOM", label: "Classroom" }, { value: "LAB", label: "Laboratory" }
    ]);
  } else if (type === "faculty") {
    const selected = record?.qualifiedSubjectIds || [];
    fields += fieldMarkup("Maximum sessions per week", "maxSessionsPerWeek", record?.maxSessionsPerWeek ?? 18, null, 'type="number" min="1" max="40" required');
    fields += `<div class="resource-form-fields"><span class="resource-field-label">Subjects this faculty member can teach</span><div class="check-options">${state.catalog.subjects.map(subject => `
      <label><input type="checkbox" name="qualifiedSubjectIds" value="${escapeHtml(subject.id)}" ${selected.includes(subject.id) ? "checked" : ""}> ${escapeHtml(subject.name)}</label>`).join("")}</div></div>`;
  } else if (type === "requirements") {
    fields += fieldMarkup("Section", "sectionId", record?.sectionId || state.catalog.sections[0]?.id || "", state.catalog.sections.map(item => ({ value: item.id, label: item.name })));
    fields += fieldMarkup("Subject", "subjectId", record?.subjectId || state.catalog.subjects[0]?.id || "", state.catalog.subjects.map(item => ({ value: item.id, label: item.name })));
    fields += fieldMarkup("Faculty", "facultyId", record?.facultyId || state.catalog.faculty[0]?.id || "", state.catalog.faculty.map(item => ({ value: item.id, label: item.name })));
    fields += fieldMarkup("Sessions per week", "sessionsPerWeek", record?.sessionsPerWeek ?? 2, null, 'type="number" min="1" max="10" required');
    fields += fieldMarkup("Room type", "roomType", record?.roomType || "", [
      { value: "", label: "Use subject requirement" }, { value: "CLASSROOM", label: "Classroom" }, { value: "LAB", label: "Laboratory" }
    ]);
  }

  $("#resourceFields").innerHTML = `<div class="resource-form-fields">${fields}</div>`;
  $("#resourceFormTitle").textContent = record ? `Edit ${resourceLabels[type]}` : `Add ${resourceLabels[type]}`;
  $("#resourceSubmit").textContent = record ? "Save changes" : "Add record";
  $("#cancelResourceEdit").classList.toggle("hidden", !record);
}

function changeResourceType(type) {
  if (!Object.hasOwn(resourceLabels, type)) return;
  state.resourceType = type;
  state.editingResourceId = null;
  $("#csvImportType").value = type;
  clearCsvPreview();
  renderAcademicResources();
}

function editAcademicResource(id) {
  const record = getById(state.catalog[state.resourceType], id);
  if (!record) return;
  state.editingResourceId = id;
  renderResourceForm(record);
  $("#resourceForm").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function reloadAcademicCatalog() {
  state.catalog = await request("/api/catalog");
  populateDisruptionFields();
  populateSlots();
  renderSummary();
  renderTimetable();
}

async function removeAcademicResource(id) {
  if (!window.confirm(`Delete ${id}? Records that are used by teaching requirements cannot be removed.`)) return;
  try {
    await request(`/api/catalog/${state.resourceType}/${encodeURIComponent(id)}`, { method: "DELETE" });
    state.editingResourceId = null;
    await reloadAcademicCatalog();
    showToast("Academic record deleted.");
  } catch (error) {
    $("#resourceFormStatus").textContent = error.message;
  }
}

async function saveAcademicResource(event) {
  event.preventDefault();
  const form = $("#resourceForm");
  const values = Object.fromEntries(new FormData(form).entries());
  const type = state.resourceType;
  if (["sections", "rooms", "requirements", "faculty"].includes(type)) {
    for (const key of ["size", "capacity", "sessionsPerWeek", "maxSessionsPerWeek"]) {
      if (values[key] !== undefined) values[key] = Number(values[key]);
    }
  }
  if (type === "faculty") {
    values.qualifiedSubjectIds = [...form.querySelectorAll('input[name="qualifiedSubjectIds"]:checked')].map(input => input.value);
  }
  if (type === "subjects" && values.roomType === "") values.roomType = null;
  if (type === "requirements" && values.roomType === "") values.roomType = null;
  const method = state.editingResourceId ? "PUT" : "POST";
  const endpoint = state.editingResourceId
    ? `/api/catalog/${type}/${encodeURIComponent(state.editingResourceId)}`
    : `/api/catalog/${type}`;
  $("#resourceSubmit").disabled = true;
  $("#resourceFormStatus").textContent = "Saving record…";
  try {
    await request(endpoint, { method, body: JSON.stringify(values) });
    state.editingResourceId = null;
    await reloadAcademicCatalog();
    $("#resourceFormStatus").textContent = "Changes saved to PostgreSQL.";
    showToast("Academic records updated.");
  } catch (error) {
    $("#resourceFormStatus").textContent = error.message;
  } finally {
    $("#resourceSubmit").disabled = false;
  }
}

function populateDisruptionFields() {
  const type = $("#disruptionType").value;
  const field = $("#resourceField");
  const select = $("#resourceSelect");
  const options = type === "FACULTY_UNAVAILABLE" ? state.catalog.faculty
    : type === "ROOM_UNAVAILABLE" ? state.catalog.rooms
      : type === "SECTION_CANCELLATION" ? state.catalog.sections : [];
  field.classList.toggle("hidden", type === "CAMPUS_CLOSURE");
  select.innerHTML = options.map(item =>
    `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`
  ).join("");
}

function populateSlots() {
  $("#slotSelect").innerHTML = '<option value="">Entire day</option>' +
    state.catalog.slots.filter(slot => !slot.isBreak).map(slot =>
      `<option value="${escapeHtml(slot.id)}">${escapeHtml(slot.label)}</option>`
    ).join("");
}

async function refreshSavedSchedules() {
  try {
    const result = await request("/api/schedules");
    state.savedSchedules = result.schedules;
    $("#savedStatus").textContent = result.schedules.length
      ? "Stored in your PostgreSQL database."
      : "No saved timetables yet.";
    renderSavedSchedules();
  } catch (error) {
    state.savedSchedules = [];
    $("#savedStatus").textContent = error.message.includes("DATABASE_URL")
      ? "Connect PostgreSQL to enable saved schedules."
      : error.message;
    renderSavedSchedules();
  }
}

function renderSavedSchedules() {
  $("#savedCount").textContent = state.savedSchedules.length;
  const list = $("#savedList");
  if (!state.savedSchedules.length) {
    list.innerHTML = '<p class="saved-empty">Your saved timetables will appear here.</p>';
    return;
  }

  list.innerHTML = state.savedSchedules.map(schedule => {
    const expanded = state.expandedScheduleId === schedule.id;
    return `<article class="saved-item">
      <div class="saved-item-main">
        <div class="saved-item-copy">
          <strong>${escapeHtml(schedule.name)}</strong>
          <small>Version ${schedule.latestVersion || 1} · Updated ${new Date(schedule.updatedAt).toLocaleDateString()}</small>
        </div>
        <button class="saved-action" type="button" data-open-schedule="${schedule.id}">Open</button>
        <button class="saved-action muted" type="button" data-history-schedule="${schedule.id}">${expanded ? "Hide" : "History"}</button>
      </div>
      ${expanded ? '<div class="saved-history" data-history-content="' + schedule.id + '"><span>Loading versions…</span></div>' : ""}
    </article>`;
  }).join("");

  list.querySelectorAll("[data-open-schedule]").forEach(button => {
    button.addEventListener("click", () => openSavedSchedule(button.dataset.openSchedule));
  });
  list.querySelectorAll("[data-history-schedule]").forEach(button => {
    button.addEventListener("click", () => toggleScheduleHistory(button.dataset.historySchedule));
  });
  if (state.expandedScheduleId) loadScheduleHistory(state.expandedScheduleId);
}

async function openSavedSchedule(scheduleId) {
  try {
    const schedule = await request(`/api/schedules/${scheduleId}`);
    const latest = schedule.versions[0];
    if (!latest) throw new Error("This timetable has no saved versions.");
    state.activeScheduleId = schedule.id;
    state.entries = latest.entries;
    state.previewEntries = null;
    $("#restoreTimetable").classList.add("hidden");
    $("#scheduleName").value = schedule.name;
    renderSummary();
    renderTimetable();
    showToast(`Opened ${schedule.name}, version ${latest.version}.`);
  } catch (error) {
    showToast(error.message);
  }
}

async function toggleScheduleHistory(scheduleId) {
  state.expandedScheduleId = state.expandedScheduleId === scheduleId ? null : scheduleId;
  renderSavedSchedules();
}

async function loadScheduleHistory(scheduleId) {
  const container = document.querySelector(`[data-history-content="${scheduleId}"]`);
  if (!container) return;
  try {
    const schedule = await request(`/api/schedules/${scheduleId}`);
    container.innerHTML = schedule.versions.map(version => `
      <div class="version-row">
        <div><strong>Version ${version.version}</strong><small>${escapeHtml(version.changeNote || "Saved timetable")} · ${new Date(version.createdAt).toLocaleString()}</small></div>
        ${currentUser?.role === "ADMIN" ? `<button class="saved-action muted" type="button" data-restore-version="${version.id}">Restore</button>` : ""}
      </div>`
    ).join("");
    container.querySelectorAll("[data-restore-version]").forEach(button => {
      button.addEventListener("click", () => restoreSavedVersion(scheduleId, button.dataset.restoreVersion));
    });
  } catch (error) {
    container.textContent = error.message;
  }
}

async function restoreSavedVersion(scheduleId, versionId) {
  try {
    const result = await request(`/api/schedules/${scheduleId}/restore`, {
      method: "POST",
      body: JSON.stringify({ versionId })
    });
    state.activeScheduleId = scheduleId;
    state.entries = result.entries;
    state.previewEntries = null;
    $("#restoreTimetable").classList.add("hidden");
    renderSummary();
    renderTimetable();
    await refreshSavedSchedules();
    showToast(`Restored as new version ${result.version}.`);
  } catch (error) {
    showToast(error.message);
  }
}

async function saveCurrentSchedule(event) {
  event.preventDefault();
  const button = $("#saveScheduleButton");
  const name = $("#scheduleName").value.trim();
  if (!name) return showToast("Enter a name for this timetable.");
  if (!state.entries.length) return showToast("Generate a timetable before saving.");
  button.disabled = true;
  button.textContent = "Saving…";
  try {
    const result = state.activeScheduleId
      ? await request(`/api/schedules/${state.activeScheduleId}/versions`, {
          method: "POST",
          body: JSON.stringify({ entries: state.entries, changeNote: "Saved from the timetable dashboard" })
        })
      : await request("/api/schedules", {
          method: "POST",
          body: JSON.stringify({ name, entries: state.entries })
        });
    state.activeScheduleId = result.id || state.activeScheduleId;
    await refreshSavedSchedules();
    showToast(`Timetable saved as version ${result.version || result.latestVersion}.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
    button.innerHTML = 'Save current timetable <span>↓</span>';
  }
}

async function generateSchedule() {
  if (state.activeScheduleId) {
    state.activeScheduleId = null;
    $("#scheduleName").value = "CSE weekly timetable";
  }
  const button = $("#generateButton");
  button.disabled = true;
  try {
    const result = await request("/api/schedule/generate", { method: "POST", body: "{}" });
    state.entries = result.entries;
    state.previewEntries = null;
    $("#restoreTimetable").classList.add("hidden");
    state.selectedSection = "all";
    $("#sectionFilter").value = "all";
    $("#scenarioResults").classList.add("hidden");
    renderSummary();
    renderTimetable();
    showToast(result.unscheduled.length ? "Schedule generated with some unplaced sessions." : "Timetable generated successfully.");
  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
  }
}

function describeDisruption(disruption) {
  const typeLabels = {
    FACULTY_UNAVAILABLE: "Faculty unavailable",
    ROOM_UNAVAILABLE: "Room unavailable",
    SECTION_CANCELLATION: "Section cancellation",
    CAMPUS_CLOSURE: "Campus closure"
  };
  const resource = disruption.entityId
    ? getById(disruption.type === "FACULTY_UNAVAILABLE" ? state.catalog.faculty
      : disruption.type === "ROOM_UNAVAILABLE" ? state.catalog.rooms : state.catalog.sections, disruption.entityId)?.name
    : "Entire campus";
  return `${typeLabels[disruption.type]} · ${resource || disruption.entityId || ""} · ${disruption.day}${disruption.slotId ? " · " + getById(state.catalog.slots, disruption.slotId)?.label : ""}`;
}

function renderChangeDetails(alternative) {
  const score = alternative.score || {};
  if (score.cancelledSessions) {
    return `<p class="score-note">${score.cancelledSessions} session(s) are proposed for cancellation. Review the impact before applying this option.</p>`;
  }

  const changes = score.changes || [];
  if (!changes.length) return '<p class="score-note">No timetable moves are required.</p>';

  const details = changes.slice(0, 4).map(change => {
    const previous = state.entries.find(entry => entry.id === change.entryId);
    const next = alternative.entries.find(entry => entry.id === change.entryId);
    if (!previous || !next) return "";
    const subject = getById(state.catalog.subjects, next.subjectId)?.name || next.subjectId;
    const section = getById(state.catalog.sections, next.sectionId)?.name || next.sectionId;
    const room = getById(state.catalog.rooms, next.roomId)?.name || next.roomId;
    const slot = getById(state.catalog.slots, next.slotId)?.label || next.slotId;
    return `<li><strong>${escapeHtml(subject)}</strong><span>${escapeHtml(section)} · ${escapeHtml(next.day)}, ${escapeHtml(slot)} · ${escapeHtml(room)}</span></li>`;
  }).filter(Boolean);

  const extraCount = changes.length - details.length;
  return `<p class="score-note">Change score: ${score.totalCost} · ${changes.length} session move(s) · ${score.gapCount || 0} timetable gap(s)</p>
    <ul class="change-list">${details.join("")}${extraCount > 0 ? `<li class="more-changes">+${extraCount} more adjustment(s)</li>` : ""}</ul>`;
}

function renderScenario(result, disruption) {
  const panel = $("#scenarioResults");
  panel.classList.remove("hidden");
  $("#scenarioTitle").textContent = result.status === "NO_IMPACT" ? "No timetable changes needed" : "Rescheduling options";
  $("#scenarioDescription").textContent = describeDisruption(disruption);
  const content = $("#scenarioContent");
  if (!result.alternatives?.length) {
    content.innerHTML = '<div class="result-message">No feasible alternative was found without breaking a scheduling constraint. The original timetable has not been changed.</div>';
    return;
  }
  content.innerHTML = result.alternatives.map((alternative, index) => `
    <article class="alternative ${index === 0 ? "recommended" : ""}">
      <div class="alternative-head">
        <strong>${escapeHtml(alternative.label)}</strong>
        ${alternative.recommended ? '<span class="recommend-label">LOWEST DISRUPTION</span>' : ""}
      </div>
      ${renderChangeDetails(alternative)}
      <div class="alternative-actions">
        <button type="button" data-alternative="${index}">Preview timetable</button>
        <span class="resource-meta">Option ${alternative.rank || index + 1}</span>
      </div>
    </article>`
  ).join("");
  content.querySelectorAll("[data-alternative]").forEach(button => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.alternative);
      state.alternatives = result.alternatives;
      const preview = result.alternatives[index];
      renderPreview(preview);
    });
  });
}

function renderPreview(alternative) {
  state.previewEntries = alternative.entries;
  $("#restoreTimetable").classList.remove("hidden");
  renderTimetable();
  showToast("Preview shown. Your current timetable has not been changed.");
  $("#timetable").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function simulateScenario(event) {
  event.preventDefault();
  const button = $("#simulateButton");
  const errorBox = $("#formError");
  errorBox.classList.add("hidden");
  const type = $("#disruptionType").value;
  const disruption = {
    type,
    day: $("#daySelect").value,
    ...(type === "CAMPUS_CLOSURE" ? {} : { entityId: $("#resourceSelect").value }),
    ...($("#slotSelect").value ? { slotId: $("#slotSelect").value } : {})
  };
  button.disabled = true;
  button.textContent = "Analysing…";
  try {
    const result = await request("/api/scenarios/simulate", {
      method: "POST",
      body: JSON.stringify({ disruption, entries: state.entries })
    });
    renderScenario(result, disruption);
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.classList.remove("hidden");
  } finally {
    button.disabled = false;
    button.innerHTML = 'Simulate disruption <span>→</span>';
  }
}

function exportCsv() {
  if (!state.entries.length) return showToast("Generate a timetable before exporting.");
  const headings = ["Day", "Time", "Section", "Subject", "Faculty", "Room"];
  const lines = state.entries.map(entry => {
    const values = [
      entry.day,
      getById(state.catalog.slots, entry.slotId)?.label,
      getById(state.catalog.sections, entry.sectionId)?.name,
      getById(state.catalog.subjects, entry.subjectId)?.name,
      getById(state.catalog.faculty, entry.facultyId)?.name,
      getById(state.catalog.rooms, entry.roomId)?.name
    ];
    return values.map(value => '"' + String(value ?? "").replace(/"/g, '""') + '"').join(",");
  });
  const blob = new Blob([[headings.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "instep-timetable.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function applyAppearance(theme, pattern) {
  const allowedThemes = ["indigo", "orange", "forest", "rose", "slate"];
  const allowedPatterns = ["plain", "dots", "grid", "diagonal"];
  const selectedTheme = allowedThemes.includes(theme) ? theme : "indigo";
  const selectedPattern = allowedPatterns.includes(pattern) ? pattern : "plain";

  document.body.dataset.theme = selectedTheme;
  document.body.dataset.pattern = selectedPattern;
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    "content",
    getComputedStyle(document.body).getPropertyValue("--page").trim() || "#f6f7f9"
  );
  $("#themeSelect").value = selectedTheme;
  $("#patternSelect").value = selectedPattern;
}

function setupAppearance() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem("instep-appearance") || "{}");
  } catch {
    saved = {};
  }

  applyAppearance(saved.theme, saved.pattern);
  const menu = $(".appearance-menu");

  const save = () => {
    const theme = $("#themeSelect").value;
    const pattern = $("#patternSelect").value;
    applyAppearance(theme, pattern);
    localStorage.setItem("instep-appearance", JSON.stringify({ theme, pattern }));
  };

  $("#themeSelect").addEventListener("change", save);
  $("#patternSelect").addEventListener("change", save);
  document.addEventListener("click", event => {
    if (!menu.contains(event.target)) menu.open = false;
  });
}

async function initializeWorkspace() {
  try {
    setupAppearance();
    $("#appShell").classList.remove("hidden");
    $("#authScreen").classList.add("hidden");
    $("#accountName").textContent = currentUser.displayName;
    const isAdmin = currentUser.role === "ADMIN";
    $(".admin-nav").classList.toggle("hidden", !isAdmin);
    $("#accounts").classList.toggle("hidden", !isAdmin);
    $("#availability").classList.toggle("hidden", !isAdmin);
    if (!isAdmin) {
      $("#resourceForm").classList.add("hidden");
      $("#generateButton").classList.add("hidden");
      $("#refreshButton").classList.add("hidden");
      $("#saveScheduleButton").classList.add("hidden");
    }
    state.catalog = await request("/api/catalog");
    if (isAdmin) {
      populateAccountFaculty();
      $("#accountRole").addEventListener("change", populateAccountFaculty);
      $("#accountForm").addEventListener("submit", createAccount);
      await loadAccounts();
      renderAvailabilityEditors();
      $("#availabilityFaculty").addEventListener("change", renderAvailabilityEditors);
      $("#availabilitySection").addEventListener("change", renderAvailabilityEditors);
      $("#saveFacultyAvailability").addEventListener("click", () => saveAvailability("faculty"));
      $("#saveSectionBlocks").addEventListener("click", () => saveAvailability("section"));
    }
    populateDisruptionFields();
    populateSlots();
    document.querySelectorAll(".nav-link").forEach(link => {
      link.addEventListener("click", () => {
        document.querySelectorAll(".nav-link").forEach(item => item.classList.remove("active"));
        link.classList.add("active");
      });
    });
    $("#disruptionType").addEventListener("change", populateDisruptionFields);
    $("#saveScheduleForm").addEventListener("submit", saveCurrentSchedule);
    $("#resourceForm").addEventListener("submit", saveAcademicResource);
    $("#csvImportType").addEventListener("change", clearCsvPreview);
    $("#csvImportFile").addEventListener("change", clearCsvPreview);
    $("#downloadCsvTemplate").addEventListener("click", downloadCsvTemplate);
    $("#previewCsvButton").addEventListener("click", previewCsvImport);
    $("#commitCsvImport").addEventListener("click", commitCsvImport);
    $("#cancelResourceEdit").addEventListener("click", () => { state.editingResourceId = null; renderResourceForm(); });
    document.querySelectorAll("[data-resource-tab]").forEach(button => button.addEventListener("click", () => changeResourceType(button.dataset.resourceTab)));
    $("#sectionFilter").addEventListener("change", event => {
      state.selectedSection = event.target.value;
      renderTimetable();
    });
    $("#scenarioForm").addEventListener("submit", simulateScenario);
    $("#generateButton").addEventListener("click", generateSchedule);
    $("#refreshButton").addEventListener("click", generateSchedule);
    $("#downloadButton").addEventListener("click", exportCsv);
    $("#restoreTimetable").addEventListener("click", () => {
      state.previewEntries = null;
      $("#restoreTimetable").classList.add("hidden");
      renderTimetable();
      showToast("Returned to the current timetable.");
    });
    $("#closeResults").addEventListener("click", () => $("#scenarioResults").classList.add("hidden"));
    if (isAdmin) {
      await generateSchedule();
      await refreshSavedSchedules();
    } else {
      await refreshSavedSchedules();
      if (state.savedSchedules.length) {
        await openSavedSchedule(state.savedSchedules[0].id);
      } else {
        $("#timetableBody").innerHTML = '<tr><td colspan="6" class="loading-cell">No timetable has been published yet.</td></tr>';
      }
    }
  } catch (error) {
    $("#timetableBody").innerHTML = `<tr><td colspan="6" class="loading-cell">${escapeHtml(error.message)}. Check that the INSTEP server is running.</td></tr>`;
  }
}

async function loadAccounts() {
  const result = await request("/api/auth/users");
  const users = result.users;
  $("#accountCount").textContent = users.length;
  $("#accountList").innerHTML = users.length ? users.map(user =>
    '<article class="managed-resource-item account-row"><div><strong>' + escapeHtml(user.displayName) + '</strong><small>' + escapeHtml(user.email) + " · " + user.role + " · " + escapeHtml(user.facultyId || "No faculty link") + '</small></div><div class="managed-resource-actions"><span class="account-status ' + (user.isActive ? "active" : "inactive") + '">' + (user.isActive ? "Active" : "Inactive") + '</span><button type="button" data-toggle-account="' + user.id + '" data-active="' + user.isActive + '">' + (user.isActive ? "Deactivate" : "Activate") + '</button></div></article>'
  ).join("") : '<p class="saved-empty">No user accounts yet.</p>';
  $("#accountList").querySelectorAll("[data-toggle-account]").forEach(button => {
    button.addEventListener("click", async () => {
      const nextActive = button.dataset.active !== "true";
      if (!window.confirm((nextActive ? "Activate" : "Deactivate") + " this account?")) return;
      try {
        await request("/api/auth/users/" + button.dataset.toggleAccount + "/active", { method: "PATCH", body: JSON.stringify({ isActive: nextActive }) });
        await loadAccounts();
        showToast(nextActive ? "Account activated." : "Account deactivated; active sessions were ended.");
      } catch (error) { showToast(error.message); }
    });
  });
}

function populateAccountFaculty() {
  $("#accountFaculty").innerHTML = state.catalog.faculty.map(item => '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(item.name) + " · " + escapeHtml(item.id) + '</option>').join("");
  const isFaculty = $("#accountRole").value === "FACULTY";
  $("#facultyAccountField").classList.toggle("hidden", !isFaculty);
  $("#accountFaculty").required = isFaculty;
}

async function createAccount(event) {
  event.preventDefault();
  const form = $("#accountForm");
  const values = Object.fromEntries(new FormData(form).entries());
  if (values.role === "ADMIN") values.facultyId = null;
  const button = $("#createAccountButton");
  button.disabled = true;
  $("#accountFormStatus").textContent = "Creating account…";
  try {
    await request("/api/auth/users", { method: "POST", body: JSON.stringify(values) });
    form.reset();
    populateAccountFaculty();
    await loadAccounts();
    $("#accountFormStatus").textContent = "Account created. Share the temporary password securely with its owner.";
    showToast("User account created.");
  } catch (error) { $("#accountFormStatus").textContent = error.message; }
  finally { button.disabled = false; }
}

async function showLogin() {
  $("#appShell").classList.add("hidden");
  $("#authScreen").classList.remove("hidden");
  $("#loginPassword").value = "";
  $("#loginEmail").focus();
}

let registrationAvailable = false;
let authMode = "login";
async function setupRegistration() {
  try {
    const result = await request("/api/auth/registration-available");
    registrationAvailable = result.available;
    $("#authModeButton").classList.toggle("hidden", !registrationAvailable);
  } catch { $("#authModeButton").classList.add("hidden"); }
}
function setAuthMode(mode) {
  authMode = mode;
  const registering = mode === "register";
  $("#authTitle").textContent = registering ? "Create your INSTEP account" : "Sign in to INSTEP";
  $("#loginButton").textContent = registering ? "Create administrator account" : "Sign in";
  $("#authModeButton").textContent = registering ? "Already have an account? Sign in" : "First time here? Create administrator account";
  $("#registerNameField").classList.toggle("hidden", !registering);
  $("#registerName").required = registering;
  $("#loginPassword").setAttribute("autocomplete", registering ? "new-password" : "current-password");
  $("#loginError").classList.add("hidden");
}
async function signIn(event) {
  event.preventDefault();
  const button = $("#loginButton");
  const errorBox = $("#loginError");
  errorBox.classList.add("hidden");
  button.disabled = true;
  button.textContent = "Signing in…";
  try {
    const registering = authMode === "register";
    const result = await request(registering ? "/api/auth/register" : "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: $("#loginEmail").value, password: $("#loginPassword").value, ...(registering ? { displayName: $("#registerName").value } : {}) })
    });
    currentUser = result.user;
    csrfToken = result.csrfToken;
    await initializeWorkspace();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.classList.remove("hidden");
  } finally {
    button.disabled = false;
    button.textContent = "Sign in";
  }
}

async function signOut() {
  try {
    await request("/api/auth/logout", { method: "POST", body: "{}" });
    window.location.reload();
  } catch (error) {
    showToast(error.message);
  }
}

async function start() {
  $("#loginForm").addEventListener("submit", signIn);
  $("#authModeButton").addEventListener("click", () => setAuthMode(authMode === "login" ? "register" : "login"));
  $("#logoutButton").addEventListener("click", signOut);
  try {
    const session = await request("/api/auth/me");
    currentUser = session.user;
    csrfToken = session.csrfToken;
    await initializeWorkspace();
  } catch {
    await showLogin();
    await setupRegistration();
  }
}

start();

