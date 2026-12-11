/* =========================================================
   ROADWATCH 2.0
   Application Controller
   ========================================================= */

(() => {
    "use strict";

    const $ = id => document.getElementById(id);

    const view = $("pageView");
    const sidebar = $("sidebar");
    const dialog = $("authDialog");

    const homeHTML = view.innerHTML;

    const categories = [
        "Roads & Potholes",
        "Street Lighting",
        "Drainage & Flooding",
        "Pavements & Footpaths",
        "Parks & Public Spaces",
        "Waste & Fly-tipping",
        "Signs & Signals",
        "Other"
    ];

    const statuses = [
        "Submitted",
        "Under Review",
        "Assigned",
        "In Progress",
        "Resolved",
        "Rejected"
    ];

    const priorities = [
        "Low",
        "Medium",
        "High",
        "Critical"
    ];

    const titles = {
        home: "Overview",
        explore: "Explore",
        report: "Report an issue",
        dashboard: "My dashboard",
        analytics: "Analytics",
        staff: "Authority workspace",
        account: "Account settings",
        about: "About RoadWatch",
        privacy: "Privacy",
        help: "Help and support",
        tracking: "Report tracking"
    };

    const state = {
        reports: [],
        hasMore: false,
        page: "home",
        renderId: 0,
        pendingPage: "",
        coordinates: null,
        files: [],
        refreshing: false
    };


    /* =====================================================
       UTILITIES
       ===================================================== */

    function escape(value) {
        return String(value ?? "").replace(
            /[&<>"']/g,
            char => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            })[char]
        );
    }

    function slug(value) {
        return String(value ?? "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-");
    }

    function date(value) {
        if (!value) return "Not available";

        const parsed = new Date(value);

        return Number.isNaN(parsed.getTime())
            ? "Not available"
            : parsed.toLocaleString("en-GB");
    }

    function options(values, selected = "") {
        return values.map(value => `
            <option value="${escape(value)}"
                ${value === selected ? "selected" : ""}>
                ${escape(value)}
            </option>
        `).join("");
    }

    function badge(value, type = "status") {
        return `
            <span class="${type}-badge ${type}-${slug(value)}">
                ${escape(value)}
            </span>
        `;
    }

    function toast(message, type = "success") {
        const item = document.createElement("div");

        item.className = `toast ${type}`;
        item.textContent = message;

        $("toastContainer").appendChild(item);

        setTimeout(() => item.remove(), 5000);
    }

    function loading(message = "Loading workspace...") {
        view.innerHTML = `
            <div class="loading-state">
                <div class="spinner"></div>
                <p>${escape(message)}</p>
            </div>
        `;
    }

    function errorPage(error) {
        view.innerHTML = `
            <div class="empty-state glass-panel">
                <div class="empty-icon">!</div>
                <h3>Unable to load this page</h3>
                <p>${escape(error.message)}</p>
                <button class="button button-primary"
                        data-action="refresh">
                    Try again
                </button>
            </div>
        `;
    }

    function header(title, description, actions = "") {
        return `
            <div class="page-header">
                <div>
                    <span class="eyebrow">
                        ROADWATCH INTELLIGENCE
                    </span>
                    <h1>${escape(title)}</h1>
                    <p>${escape(description)}</p>
                </div>

                <div class="page-actions">
                    ${actions}
                </div>
            </div>
        `;
    }

    function field(label, input) {
        return `
            <label class="form-group">
                <span class="form-label">${escape(label)}</span>
                ${input}
            </label>
        `;
    }

    function navigate(page) {
        if (location.hash === `#${page}`) {
            render();
        } else {
            location.hash = page;
        }
    }


    /* =====================================================
       SESSION AND AUTHENTICATION
       ===================================================== */

    function updateSession() {
        const signedIn = Auth.isSignedIn();
        const session = Auth.current();

        $("loginButton").hidden = signedIn;
        $("registerButton").hidden = signedIn;
        $("accountButton").hidden = !signedIn;
        $("logoutButton").hidden = !signedIn;

        $("staffNavigation").hidden =
            !signedIn || !Auth.isStaff();

        const name =
            session?.claims?.name ||
            session?.username ||
            "R";

        $("accountInitial").textContent =
            name.charAt(0).toUpperCase();
    }

    function requireAuth(page) {
        if (Auth.isSignedIn()) return true;

        state.pendingPage = page;

        view.innerHTML = `
            <div class="empty-state glass-panel">
                <div class="empty-icon">◇</div>
                <h3>Secure workspace</h3>
                <p>Sign in to access this feature.</p>

                <button class="button button-primary"
                        data-auth="signin">
                    Sign in
                </button>
            </div>
        `;

        return false;
    }

    function openAuth(mode = "signin", email = "") {
        const emailInput = field(
            "Email address",
            `<input type="email"
                    name="email"
                    value="${escape(email)}"
                    autocomplete="email"
                    required>`
        );

        const passwordInput = (
            label,
            name = "password",
            autocomplete = "current-password"
        ) => field(label, `
            <input type="password"
                   name="${name}"
                   autocomplete="${autocomplete}"
                   required>
        `);

        const codeInput = field(
            "Verification code",
            `<input name="code"
                    inputmode="numeric"
                    autocomplete="one-time-code"
                    required>`
        );

        const passwordRules = `
            <div class="password-requirements">
                Use at least 10 characters, including
                uppercase and lowercase letters,
                a number and a special character.
            </div>
        `;

        const forms = {
            signin: {
                title: "Welcome back",
                description: "Sign in to your RoadWatch workspace.",
                fields: emailInput + passwordInput("Password"),
                button: "Sign in",
                links: `
                    <button type="button" class="auth-link"
                            data-auth="forgot">
                        Forgot password?
                    </button>
                    <button type="button" class="auth-link"
                            data-auth="signup">
                        Create an account
                    </button>
                    <button type="button" class="auth-link"
                            data-auth="verify">
                        Verify your email
                    </button>
                `
            },

            signup: {
                title: "Create your account",
                description: "Join the RoadWatch community.",
                fields:
                    field("Full name", `
                        <input name="name"
                               autocomplete="name"
                               required>
                    `) +
                    emailInput +
                    passwordInput(
                        "Password",
                        "password",
                        "new-password"
                    ) +
                    passwordRules,
                button: "Create account",
                links: `
                    <button type="button" class="auth-link"
                            data-auth="signin">
                        Already registered? Sign in
                    </button>
                `
            },

            verify: {
                title: "Verify your email",
                description: "Enter the code sent to your email.",
                fields: emailInput + codeInput,
                button: "Verify account",
                links: `
                    <button type="button" class="auth-link"
                            data-action="resend">
                        Resend verification code
                    </button>
                    <button type="button" class="auth-link"
                            data-auth="signin">
                        Back to sign in
                    </button>
                `
            },

            forgot: {
                title: "Forgot password?",
                description: "Request a password recovery code.",
                fields: emailInput,
                button: "Send recovery code",
                links: `
                    <button type="button" class="auth-link"
                            data-auth="reset">
                        Already have a recovery code?
                    </button>
                    <button type="button" class="auth-link"
                            data-auth="signin">
                        Back to sign in
                    </button>
                `
            },

            reset: {
                title: "Reset your password",
                description: "Enter your recovery code and new password.",
                fields:
                    emailInput +
                    codeInput +
                    passwordInput(
                        "New password",
                        "password",
                        "new-password"
                    ) +
                    passwordRules,
                button: "Reset password",
                links: `
                    <button type="button" class="auth-link"
                            data-auth="signin">
                        Back to sign in
                    </button>
                `
            },

            change: {
                title: "Change password",
                description: "Update your account security.",
                fields:
                    passwordInput(
                        "Current password",
                        "oldPassword"
                    ) +
                    passwordInput(
                        "New password",
                        "password",
                        "new-password"
                    ) +
                    passwordRules,
                button: "Update password",
                links: ""
            }
        };

        const form = forms[mode] || forms.signin;

        $("authContent").innerHTML = `
            <span class="eyebrow">SECURE ACCESS</span>

            <h2>${form.title}</h2>
            <p>${form.description}</p>

            <form id="authenticationForm"
                  class="auth-form"
                  data-mode="${escape(mode)}">

                ${form.fields}

                <div id="authError"
                     class="form-error"
                     role="alert"
                     hidden></div>

                <button type="submit"
                        class="button button-primary button-full">
                    ${form.button}
                </button>

                <div class="auth-links">
                    ${form.links}
                </div>

            </form>
        `;

        if (!dialog.open) dialog.showModal();
    }

    async function submitAuth(form) {
        const data = Object.fromEntries(new FormData(form));
        const mode = form.dataset.mode;
        const button = form.querySelector('[type="submit"]');

        const email = (data.email || "").trim();

        button.disabled = true;
        $("authError").hidden = true;

        try {
            switch (mode) {
                case "signin":
                    await Auth.signIn(email, data.password);

                    dialog.close();
                    updateSession();

                    toast("Successfully signed in.");

                    const destination =
                        state.pendingPage || "dashboard";

                    state.pendingPage = "";
                    navigate(destination);
                    break;

                case "signup":
                    await Auth.signUp(
                        email,
                        data.password,
                        data.name.trim()
                    );

                    toast("Account created. Check your email.");
                    openAuth("verify", email);
                    break;

                case "verify":
                    await Auth.confirm(email, data.code.trim());

                    toast("Email successfully verified.");
                    openAuth("signin", email);
                    break;

                case "forgot":
                    await Auth.forgot(email);

                    toast("Recovery code requested.");
                    openAuth("reset", email);
                    break;

                case "reset":
                    await Auth.reset(
                        email,
                        data.code.trim(),
                        data.password
                    );

                    toast("Password successfully reset.");
                    openAuth("signin", email);
                    break;

                case "change":
                    await Auth.changePassword(
                        data.oldPassword,
                        data.password
                    );

                    dialog.close();
                    toast("Password successfully changed.");
                    break;
            }

        } catch (error) {
            if (
                mode === "signin" &&
                error.code === "UserNotConfirmedException"
            ) {
                openAuth("verify", email);
                toast("Please verify your email.", "warning");
                return;
            }

            const message = $("authError");

            if (message) {
                message.textContent = error.message;
                message.hidden = false;
            }

        } finally {
            button.disabled = false;
        }
    }


    /* =====================================================
       REPORT DATA
       ===================================================== */

    async function loadReports() {
        const result = await API.list();

        return {
            items: Array.isArray(result.items)
                ? result.items
                : [],
            hasMore: Boolean(result.hasMore)
        };
    }

    function statistics(items) {
        return {
            total: items.length,

            active: items.filter(report =>
                !["Resolved", "Rejected"].includes(report.status)
            ).length,

            resolved: items.filter(report =>
                report.status === "Resolved"
            ).length,

            critical: items.filter(report =>
                report.priority === "Critical"
            ).length
        };
    }

    function statCards(items) {
        const stats = statistics(items);

        const cards = [
            ["▦", "Total reports", stats.total],
            ["◎", "Active reports", stats.active],
            ["✓", "Resolved", stats.resolved],
            ["!", "Critical priority", stats.critical]
        ];

        return `
            <div class="stats-grid">
                ${cards.map(([icon, label, value]) => `
                    <div class="stat-card tilt-card">
                        <div class="stat-icon">${icon}</div>
                        <span class="stat-label">${label}</span>
                        <strong class="stat-value">${value}</strong>
                        <span class="stat-description">
                            Current loaded records
                        </span>
                    </div>
                `).join("")}
            </div>
        `;
    }

    function reportCard(report) {
        return `
            <article class="report-card">

                <div class="report-card-header">
                    ${badge(report.status)}
                    ${badge(report.priority, "priority")}
                </div>

                <h3>${escape(report.title || report.category)}</h3>

                <p>
                    ${escape(
                        String(report.description || "")
                            .slice(0, 160)
                    )}
                </p>

                <div class="report-meta">
                    <span class="report-location">
                        ${escape(report.location || "Location not specified")}
                    </span>
                </div>

                <div class="report-card-footer">
                    <span class="report-date">
                        ${escape(date(report.createdAt))}
                    </span>

                    <a class="button button-secondary"
                       href="#tracking/${encodeURIComponent(report.reportId)}">
                        View report ↗
                    </a>
                </div>

            </article>
        `;
    }

    function emptyReports() {
        return `
            <div class="empty-state">
                <div class="empty-icon">◎</div>
                <h3>No matching reports</h3>
                <p>Create a report or adjust your filters.</p>

                <a href="#report" class="button button-primary">
                    Report an issue
                </a>
            </div>
        `;
    }

    function filterReports() {
        const search = ($("reportSearch")?.value || "")
            .trim()
            .toLowerCase();

        const status = $("statusFilter")?.value || "";
        const category = $("categoryFilter")?.value || "";
        const priority = $("priorityFilter")?.value || "";

        return state.reports.filter(report => {
            const searchable = [
                report.title,
                report.category,
                report.description,
                report.location,
                report.reportId,
                report.postcode
            ].join(" ").toLowerCase();

            return (
                searchable.includes(search) &&
                (!status || report.status === status) &&
                (!category || report.category === category) &&
                (!priority || report.priority === priority)
            );
        });
    }

    function updateReportResults() {
        const container = $("reportResults");

        if (!container) return;

        const items = filterReports();

        container.innerHTML = items.length
            ? items.map(reportCard).join("")
            : emptyReports();
    }

    function filterBar() {
        return `
            <div class="filter-bar">

                <input id="reportSearch"
                       class="search-box"
                       type="search"
                       aria-label="Search reports"
                       placeholder="Search reports...">

                <select id="statusFilter" aria-label="Filter status">
                    <option value="">All statuses</option>
                    ${options(statuses)}
                </select>

                <select id="categoryFilter" aria-label="Filter category">
                    <option value="">All categories</option>
                    ${options(categories)}
                </select>

                <select id="priorityFilter" aria-label="Filter priority">
                    <option value="">All priorities</option>
                    ${options(priorities)}
                </select>

            </div>
        `;
    }

    function paginationNotice() {
        return state.hasMore
            ? `<p class="form-help">
                Additional records exist. Statistics and filters
                currently cover only the records returned by the API.
               </p>`
            : "";
    }


    /* =====================================================
       CITIZEN AND AUTHORITY DASHBOARDS
       ===================================================== */

    function dashboardPage(staff = false) {
        view.innerHTML = `
            ${header(
                staff ? "Authority workspace" : "My dashboard",
                staff
                    ? "Review, prioritise and manage infrastructure reports."
                    : "Monitor your infrastructure reports and maintenance progress.",
                `
                    <button class="button button-secondary"
                            data-action="refresh">
                        Refresh ↻
                    </button>

                    <a href="#report" class="button button-primary">
                        New report ＋
                    </a>
                `
            )}

            <div id="dashboardStatistics">
                ${statCards(state.reports)}
            </div>

            <div id="paginationNotice">
                ${paginationNotice()}
            </div>

            <div class="section-heading">
                <h2>${staff ? "Infrastructure reports" : "Your reports"}</h2>
            </div>

            ${filterBar()}

            <div id="reportResults" class="report-grid"></div>
        `;

        updateReportResults();
    }


    /* =====================================================
       REPORT SUBMISSION
       ===================================================== */

    function reportPage() {
        state.files = [];
        state.coordinates = null;

        view.innerHTML = `
            ${header(
                "Report an issue",
                "Provide accurate information to help identify infrastructure problems."
            )}

            <form id="reportForm" class="form-panel">

                <span class="eyebrow">01 / ISSUE INFORMATION</span>

                <div class="form-grid">

                    ${field("Issue title", `
                        <input name="title"
                               maxlength="120"
                               placeholder="Example: Damaged road surface"
                               required>
                    `)}

                    ${field("Category", `
                        <select name="category" required>
                            ${options(categories)}
                        </select>
                    `)}

                    ${field("Priority", `
                        <select name="priority">
                            ${options(priorities, "Medium")}
                        </select>
                    `)}

                    ${field("Incident date", `
                        <input name="incidentDate"
                               type="date"
                               required>
                    `)}

                </div>

                ${field("Description", `
                    <textarea name="description"
                              maxlength="2000"
                              placeholder="Describe the infrastructure issue..."
                              required></textarea>
                `)}

                <span class="eyebrow">02 / LOCATION</span>

                <div class="form-grid">

                    ${field("Location", `
                        <input name="location"
                               maxlength="300"
                               placeholder="Street or public location"
                               required>
                    `)}

                    ${field("Postcode", `
                        <input name="postcode"
                               maxlength="24"
                               placeholder="Enter postcode">
                    `)}

                </div>

                <button type="button"
                        class="button button-secondary"
                        data-action="gps">
                    ◎ Use current location
                </button>

                <p id="gpsStatus" class="form-help"></p>

                <span class="eyebrow">03 / ADDITIONAL INFORMATION</span>

                <label class="checkbox-row">
                    <input type="checkbox" name="hazard">
                    This issue presents a safety hazard.
                </label>

                <label class="checkbox-row">
                    <input type="checkbox" name="accessibility">
                    This issue affects public accessibility.
                </label>

                ${field("Contact preference", `
                    <select name="contactPreference">
                        ${options(["Account", "Email", "None"])}
                    </select>
                `)}

                <span class="eyebrow">04 / PHOTO EVIDENCE</span>

                <label class="upload-zone">
                    <span class="upload-icon">＋</span>
                    <strong>Add photographs</strong>

                    <p>
                        Maximum 3 images.
                        JPEG, PNG or WebP.
                    </p>

                    <input type="file"
                           id="reportImages"
                           accept="image/jpeg,image/png,image/webp"
                           multiple>
                </label>

                <div id="imagePreviews"
                     class="image-preview-grid"></div>

                <p class="form-help">
                    Avoid including faces, vehicle registration
                    numbers or other personal information.
                </p>

                <div id="reportError"
                     class="form-error"
                     role="alert"
                     hidden></div>

                <div class="form-actions">
                    <a href="#dashboard"
                       class="button button-secondary">
                        Cancel
                    </a>

                    <button type="submit"
                            class="button button-primary">
                        Submit infrastructure report ↗
                    </button>
                </div>

            </form>
        `;

        const today = new Date();

        const localDate = [
            today.getFullYear(),
            String(today.getMonth() + 1).padStart(2, "0"),
            String(today.getDate()).padStart(2, "0")
        ].join("-");

        const dateInput =
            $("reportForm").elements.incidentDate;

        dateInput.value = localDate;
        dateInput.max = localDate;
    }

    function previewImages(input) {
        const files = Array.from(input.files);

        if (files.length > 3) {
            input.value = "";
            state.files = [];
            $("imagePreviews").replaceChildren();

            toast("Choose a maximum of three images.", "warning");
            return;
        }

        const allowed = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        const maxBytes =
            window.CIVIC_CONFIG.maxImageBytes;

        if (files.some(file =>
            !allowed.includes(file.type) ||
            file.size > maxBytes
        )) {
            input.value = "";
            state.files = [];
            $("imagePreviews").replaceChildren();

            toast("One or more images are invalid or too large.", "error");
            return;
        }

        state.files = files;

        const container = $("imagePreviews");
        container.replaceChildren();

        files.forEach(file => {
            const preview = document.createElement("div");
            preview.className = "image-preview";

            const image = document.createElement("img");
            image.alt = "Selected report photograph";

            const url = URL.createObjectURL(file);

            image.onload = image.onerror = () => {
                URL.revokeObjectURL(url);
            };

            image.src = url;

            preview.appendChild(image);
            container.appendChild(preview);
        });
    }

    function getLocation() {
        if (!navigator.geolocation) {
            toast("Location detection is unavailable.", "error");
            return;
        }

        const status = $("gpsStatus");

        status.textContent = "Requesting your location...";

        navigator.geolocation.getCurrentPosition(
            position => {
                if (!$("reportForm") || !status.isConnected) return;

                state.coordinates = {
                    lat: position.coords.latitude,
                    lon: position.coords.longitude
                };

                status.textContent =
                    "Location captured: " +
                    state.coordinates.lat.toFixed(5) +
                    ", " +
                    state.coordinates.lon.toFixed(5);

                toast("GPS location captured.");
            },

            () => {
                status.textContent =
                    "Location unavailable. Enter the location manually.";
            },

            {
                enableHighAccuracy: true,
                timeout: 15000,
                maximumAge: 0
            }
        );
    }

    async function submitReport(form) {
        const data = Object.fromEntries(new FormData(form));

        delete data.reportImages;

        data.hazard = form.elements.hazard.checked;
        data.accessibility = form.elements.accessibility.checked;

        if (state.coordinates) {
            Object.assign(data, state.coordinates);
        }

        const files = [...state.files];

        const button = form.querySelector('[type="submit"]');

        button.disabled = true;
        button.textContent = "Submitting report...";

        let created = null;

        try {
            created = await API.create(data);

            if (!created.reportId) {
                throw new Error(
                    "The API did not return a report identifier."
                );
            }

            for (const file of files) {
                button.textContent = "Uploading photographs...";

                await API.upload(created.reportId, file);
            }

            toast("Infrastructure report successfully submitted.");

            navigate(
                "tracking/" +
                encodeURIComponent(created.reportId)
            );

        } catch (error) {
            if (created?.reportId) {
                toast(
                    "Report saved, but photo upload was incomplete.",
                    "warning"
                );

                navigate(
                    "tracking/" +
                    encodeURIComponent(created.reportId)
                );

                return;
            }

            const message = $("reportError");

            if (message) {
                message.textContent = error.message;
                message.hidden = false;
            }

        } finally {
            button.disabled = false;
            button.textContent = "Submit infrastructure report ↗";
        }
    }


    /* =====================================================
       REPORT TRACKING
       ===================================================== */

    function trackingPage(report) {
        const history = Array.isArray(report.history)
            ? report.history
            : [];

        const images = Array.isArray(report.imageUrls)
            ? report.imageUrls
            : [];

        view.innerHTML = `
            ${header(
                report.title || report.category,
                "Infrastructure report details and maintenance history.",
                `
                    <a href="#dashboard"
                       class="button button-secondary">
                        Back to dashboard
                    </a>
                `
            )}

            <div class="dashboard-grid">

                <section class="dashboard-panel">

                    <div class="panel-header">
                        <h2>Report information</h2>
                        ${badge(report.status)}
                    </div>

                    <p>${escape(report.description)}</p>

                    <div class="settings-row">
                        <span>Report reference</span>
                        <strong class="report-id">
                            ${escape(report.reportId)}
                        </strong>
                    </div>

                    <div class="settings-row">
                        <span>Category</span>
                        <strong>${escape(report.category)}</strong>
                    </div>

                    <div class="settings-row">
                        <span>Priority</span>
                        ${badge(report.priority, "priority")}
                    </div>

                    <div class="settings-row">
                        <span>Location</span>
                        <strong>${escape(report.location)}</strong>
                    </div>

                    <div class="settings-row">
                        <span>Assigned to</span>
                        <strong>
                            ${escape(report.assignedTo || "Not assigned")}
                        </strong>
                    </div>

                    <div class="settings-row">
                        <span>Submitted</span>
                        <strong>${escape(date(report.createdAt))}</strong>
                    </div>

                    <div class="settings-row">
                        <span>Last updated</span>
                        <strong>${escape(date(report.updatedAt))}</strong>
                    </div>

                    <h3 class="mt-30">Photo evidence</h3>

                    <div id="reportGallery"
                         class="image-gallery"></div>

                    ${images.length === 0
                        ? "<p>No photographs available.</p>"
                        : ""}

                </section>

                <section class="dashboard-panel">

                    <div class="panel-header">
                        <h2>Maintenance timeline</h2>
                    </div>

                    <div class="timeline">

                        ${history.map(item => `
                            <div class="timeline-item completed">

                                <span class="timeline-dot"></span>

                                <h4>${escape(item.status)}</h4>

                                <p>${escape(item.note || "")}</p>

                                <span class="timeline-date">
                                    ${escape(date(item.at))}
                                </span>

                                <p>${escape(item.by || "")}</p>

                            </div>
                        `).join("")}

                    </div>

                </section>

            </div>

            ${Auth.isStaff() ? staffEditor(report) : ""}
        `;

        const gallery = $("reportGallery");

        images.forEach(item => {
            const url = typeof item === "string"
                ? item
                : item?.url;

            try {
                const parsed = new URL(url);

                if (parsed.protocol !== "https:") return;

                const image = document.createElement("img");

                image.src = parsed.href;
                image.alt = "Infrastructure report evidence";
                image.loading = "lazy";
                image.referrerPolicy = "no-referrer";

                gallery.appendChild(image);

            } catch (_) {
                // Ignore invalid image URLs.
            }
        });
    }


    /* =====================================================
       AUTHORITY REPORT MANAGEMENT
       ===================================================== */

    function staffEditor(report) {
        return `
            <form id="staffUpdateForm"
                  class="form-panel"
                  data-report-id="${escape(report.reportId)}">

                <span class="eyebrow">AUTHORISED STAFF ONLY</span>

                <h2>Manage infrastructure report</h2>

                <div class="form-grid">

                    ${field("Status", `
                        <select name="status">
                            ${options(statuses, report.status)}
                        </select>
                    `)}

                    ${field("Priority", `
                        <select name="priority">
                            ${options(priorities, report.priority)}
                        </select>
                    `)}

                </div>

                ${field("Assigned staff or team", `
                    <input name="assignedTo"
                           maxlength="100"
                           value="${escape(report.assignedTo || "")}">
                `)}

                ${field("Maintenance update", `
                    <textarea name="note"
                              maxlength="500"
                              placeholder="Add a maintenance progress note..."></textarea>
                `)}

                <button type="submit"
                        class="button button-primary">
                    Save report update
                </button>

            </form>
        `;
    }

    async function submitStaffUpdate(form) {
        if (!Auth.isStaff()) {
            toast("Staff access is required.", "error");
            return;
        }

        const button = form.querySelector('[type="submit"]');

        button.disabled = true;

        try {
            const data = Object.fromEntries(new FormData(form));

            await API.update(
                form.dataset.reportId,
                data
            );

            toast("Report successfully updated.");

            await render();

        } catch (error) {
            toast(error.message, "error");

        } finally {
            button.disabled = false;
        }
    }


    /* =====================================================
       ANALYTICS
       ===================================================== */

    function chart(title, labels, property) {
        const total = state.reports.length;

        return `
            <section class="chart-card">

                <h3>${escape(title)}</h3>

                <div class="bar-chart">

                    ${labels.map(label => {
                        const count = state.reports.filter(
                            report => report[property] === label
                        ).length;

                        return `
                            <div class="bar-row">

                                <span>${escape(label)}</span>

                                <progress
                                    value="${count}"
                                    max="${Math.max(total, 1)}"
                                    aria-label="${escape(label)}">
                                </progress>

                                <strong>${count}</strong>

                            </div>
                        `;
                    }).join("")}

                </div>

            </section>
        `;
    }

    function analyticsPage() {
        const stats = statistics(state.reports);

        const resolutionRate = stats.total
            ? Math.round(stats.resolved / stats.total * 100)
            : 0;

        view.innerHTML = `
            ${header(
                "Infrastructure analytics",
                "Insights calculated from your accessible report records.",
                `
                    <button class="button button-secondary"
                            data-action="refresh">
                        Refresh analytics ↻
                    </button>
                `
            )}

            ${statCards(state.reports)}

            ${paginationNotice()}

            <div class="analytics-grid">

                ${chart(
                    "Reports by status",
                    statuses,
                    "status"
                )}

                ${chart(
                    "Reports by category",
                    categories,
                    "category"
                )}

                ${chart(
                    "Priority distribution",
                    priorities,
                    "priority"
                )}

                <section class="chart-card">

                    <h3>Resolution rate</h3>

                    <strong class="stat-value">
                        ${resolutionRate}%
                    </strong>

                    <progress
                        value="${resolutionRate}"
                        max="100"
                        aria-label="Resolution rate">
                    </progress>

                    <p class="mt-20">
                        ${stats.resolved} of ${stats.total}
                        loaded reports have been resolved.
                    </p>

                </section>

            </div>
        `;
    }


    /* =====================================================
       ACCOUNT SETTINGS
       ===================================================== */

    function accountPage() {
        const session = Auth.current();

        const name =
            session?.claims?.name ||
            session?.username ||
            "RoadWatch user";

        const email =
            session?.claims?.email ||
            session?.username ||
            "";

        view.innerHTML = `
            ${header(
                "Account settings",
                "Manage your RoadWatch profile and preferences."
            )}

            <div class="account-grid">

                <section class="profile-card">

                    <div class="profile-avatar">
                        ${escape(name.charAt(0).toUpperCase())}
                    </div>

                    <h2>${escape(name)}</h2>
                    <p>${escape(email)}</p>

                    <div class="settings-row">
                        <span>Account role</span>
                        <strong>
                            ${Auth.isStaff() ? "Authority staff" : "Citizen"}
                        </strong>
                    </div>

                    <div class="settings-row">
                        <span>Authentication</span>
                        <strong>Amazon Cognito</strong>
                    </div>

                    <div class="settings-row">
                        <span>Email verification</span>
                        <strong>
                            ${String(session?.claims?.email_verified) === "true"
                                ? "Verified"
                                : "Not confirmed"}
                        </strong>
                    </div>

                </section>

                <section class="profile-card">

                    <h2>Security and preferences</h2>

                    <div class="settings-row">

                        <span>Account password</span>

                        <button class="button button-secondary"
                                data-auth="change">
                            Change password
                        </button>

                    </div>

                    <div class="settings-row">

                        <span>Reduce visual animations</span>

                        <input type="checkbox"
                               id="reduceMotion"
                               aria-label="Reduce visual animations"
                               ${document.body.classList.contains("reduce-motion")
                                   ? "checked"
                                   : ""}>

                    </div>

                    <div class="settings-row">

                        <span>Current session</span>

                        <button class="button button-danger"
                                data-action="signout">
                            Sign out
                        </button>

                    </div>

                </section>

            </div>
        `;
    }


    /* =====================================================
       INFORMATION PAGES
       ===================================================== */

    function explorePage() {
        view.innerHTML = `
            ${header(
                "Explore infrastructure",
                "Discover the infrastructure categories supported by RoadWatch."
            )}

            <div class="feature-grid">

                ${categories.map((category, index) => `
                    <article class="feature-card glass-panel tilt-card">

                        <span class="feature-icon">
                            ${String(index + 1).padStart(2, "0")}
                        </span>

                        <h3>${escape(category)}</h3>

                        <p>
                            Report infrastructure problems
                            within this category.
                        </p>

                        <a href="#report" class="card-link">
                            Create report ↗
                        </a>

                    </article>
                `).join("")}

            </div>
        `;
    }

    function informationPage(page) {
        const content = {
            about: `
                <h2>Building better infrastructure</h2>

                <p>
                    RoadWatch is a cloud-based infrastructure
                    reporting and maintenance management prototype.
                    Citizens can submit infrastructure issues
                    and monitor maintenance progress.
                </p>

                <h3>Cloud architecture</h3>

                <p>
                    The platform uses AWS Amplify, Amazon Cognito,
                    API Gateway, AWS Lambda, DynamoDB and Amazon S3.
                </p>

                <h3>Sustainable development</h3>

                <p>
                    RoadWatch supports the principles of
                    United Nations Sustainable Development Goal 9:
                    Industry, Innovation and Infrastructure.
                </p>

                <p>
                    This is an educational prototype, not an
                    official local authority reporting service.
                </p>
            `,

            privacy: `
                <h2>Privacy and responsible reporting</h2>

                <p>
                    Account information is processed through
                    Amazon Cognito. Infrastructure reports are
                    stored in the project's AWS environment.
                </p>

                <p>
                    Report photographs are stored in Amazon S3
                    and accessed using temporary signed URLs.
                </p>

                <p>
                    Avoid uploading personal information,
                    identifiable faces or vehicle registration numbers.
                </p>

                <p>
                    GPS information is optional and requires
                    permission from your browser.
                </p>

                <p>
                    This educational prototype should not be used
                    to submit confidential or sensitive information.
                </p>
            `,

            help: `
                <h2>How to use RoadWatch</h2>

                <h3>1. Create an account</h3>
                <p>Register and verify your email address.</p>

                <h3>2. Submit a report</h3>
                <p>
                    Select a category, describe the issue
                    and provide its location.
                </p>

                <h3>3. Upload evidence</h3>
                <p>
                    Add up to three supported photographs.
                </p>

                <h3>4. Track progress</h3>
                <p>
                    Open your dashboard to review report updates.
                </p>

                <h3>Forgot your password?</h3>

                <button class="button button-secondary"
                        data-auth="forgot">
                    Recover password
                </button>

                <h3 class="mt-30">Emergency situations</h3>

                <p>
                    RoadWatch is not an emergency response service.
                    Contact the appropriate emergency service
                    or local authority when immediate action is required.
                </p>
            `
        };

        view.innerHTML = `
            ${header(titles[page], "RoadWatch information centre.")}

            <section class="panel">
                ${content[page]}
            </section>
        `;
    }


    /* =====================================================
       APPLICATION ROUTER
       ===================================================== */

    async function render() {
        const renderId = ++state.renderId;

        const route = location.hash.slice(1) || "home";
        const [page, reportId] = route.split("/");

        state.page = page;

        $("pageTitle").textContent =
            titles[page] || "Overview";

        document.title =
            `RoadWatch | ${titles[page] || "Overview"}`;

        document.querySelectorAll("[data-page]")
            .forEach(link => {
                const active = link.dataset.page === page;

                link.classList.toggle("active", active);

                if (active) {
                    link.setAttribute("aria-current", "page");
                } else {
                    link.removeAttribute("aria-current");
                }
            });

        closeSidebar();
        updateSession();

        const protectedPages = [
            "report",
            "dashboard",
            "analytics",
            "staff",
            "tracking",
            "account"
        ];

        if (
            protectedPages.includes(page) &&
            !requireAuth(route)
        ) {
            return;
        }

        try {
            switch (page) {
                case "home":
                    view.innerHTML = homeHTML;
                    break;

                case "explore":
                    explorePage();
                    break;

                case "report":
                    reportPage();
                    break;

                case "dashboard":
                case "staff":
                case "analytics": {
                    if (page === "staff" && !Auth.isStaff()) {
                        view.innerHTML = `
                            <div class="empty-state glass-panel">
                                <h3>Access restricted</h3>
                                <p>This workspace requires staff access.</p>
                            </div>
                        `;
                        return;
                    }

                    loading("Retrieving infrastructure reports...");

                    const result = await loadReports();

                    if (renderId !== state.renderId) return;

                    state.reports = result.items;
                    state.hasMore = result.hasMore;

                    if (page === "analytics") {
                        analyticsPage();
                    } else {
                        dashboardPage(page === "staff");
                    }

                    break;
                }

                case "tracking": {
                    if (!reportId) {
                        navigate("dashboard");
                        return;
                    }

                    loading("Retrieving report details...");

                    const report = await API.get(
                        decodeURIComponent(reportId)
                    );

                    if (renderId !== state.renderId) return;

                    trackingPage(report);
                    break;
                }

                case "account":
                    accountPage();
                    break;

                case "about":
                case "privacy":
                case "help":
                    informationPage(page);
                    break;

                default:
                    navigate("home");
                    return;
            }

            window.scrollTo(0, 0);

        } catch (error) {
            if (renderId === state.renderId) {
                errorPage(error);
            }
        }
    }


    /* =====================================================
       AUTOMATIC DASHBOARD REFRESH
       ===================================================== */

    async function refreshDashboard() {
        const page = state.page;
        const renderId = state.renderId;

        if (
            document.hidden ||
            dialog.open ||
            !Auth.isSignedIn() ||
            state.refreshing ||
            !["dashboard", "staff", "analytics"].includes(page)
        ) {
            return;
        }

        state.refreshing = true;

        try {
            const result = await loadReports();

            if (
                renderId !== state.renderId ||
                !Auth.isSignedIn()
            ) {
                return;
            }

            state.reports = result.items;
            state.hasMore = result.hasMore;

            if (page === "analytics") {
                analyticsPage();
            } else {
                const stats = $("dashboardStatistics");
                const notice = $("paginationNotice");

                if (stats) {
                    stats.innerHTML = statCards(state.reports);
                }

                if (notice) {
                    notice.innerHTML = paginationNotice();
                }

                updateReportResults();
            }

        } catch (error) {
            console.warn("Dashboard refresh failed:", error.message);

        } finally {
            state.refreshing = false;
        }
    }


    /* =====================================================
       MOBILE NAVIGATION
       ===================================================== */

    function closeSidebar() {
        sidebar.classList.remove("open");

        $("menuButton").setAttribute(
            "aria-expanded",
            "false"
        );
    }

    $("menuButton").addEventListener("click", () => {
        const open = sidebar.classList.toggle("open");

        $("menuButton").setAttribute(
            "aria-expanded",
            String(open)
        );
    });


    /* =====================================================
       SIGN OUT
       ===================================================== */

    async function signOut() {
        state.renderId++;
        state.reports = [];
        state.hasMore = false;
        state.files = [];
        state.coordinates = null;
        state.pendingPage = "";

        await Auth.signOut();

        updateSession();

        toast("Successfully signed out.");

        navigate("home");
    }


    /* =====================================================
       GLOBAL EVENT HANDLERS
       ===================================================== */

    $("loginButton").addEventListener(
        "click",
        () => openAuth("signin")
    );

    $("registerButton").addEventListener(
        "click",
        () => openAuth("signup")
    );

    $("accountButton").addEventListener(
        "click",
        () => navigate("account")
    );

    $("logoutButton").addEventListener(
        "click",
        signOut
    );

    $("closeAuthDialog").addEventListener(
        "click",
        () => dialog.close()
    );

    document.addEventListener("click", async event => {
        const authButton = event.target.closest("[data-auth]");

        if (authButton) {
            const email =
                $("authenticationForm")?.elements.email?.value || "";

            openAuth(authButton.dataset.auth, email);
            return;
        }

        const action = event.target.closest("[data-action]");

        if (!action) return;

        switch (action.dataset.action) {
            case "refresh":
                await render();
                break;

            case "gps":
                getLocation();
                break;

            case "signout":
                await signOut();
                break;

            case "resend": {
                const email =
                    $("authenticationForm")?.elements.email;

                if (!email || !email.reportValidity()) return;

                action.disabled = true;

                try {
                    await Auth.resend(email.value.trim());

                    toast("Verification code requested.");

                } catch (error) {
                    toast(error.message, "error");

                } finally {
                    action.disabled = false;
                }

                break;
            }
        }
    });

    document.addEventListener("submit", async event => {
        const form = event.target;

        if (form.id === "authenticationForm") {
            event.preventDefault();
            await submitAuth(form);
        }

        if (form.id === "reportForm") {
            event.preventDefault();
            await submitReport(form);
        }

        if (form.id === "staffUpdateForm") {
            event.preventDefault();
            await submitStaffUpdate(form);
        }
    });

    document.addEventListener("input", event => {
        if (event.target.id === "reportSearch") {
            updateReportResults();
        }
    });

    document.addEventListener("change", event => {
        const id = event.target.id;

        if ([
            "statusFilter",
            "categoryFilter",
            "priorityFilter"
        ].includes(id)) {
            updateReportResults();
        }

        if (id === "reportImages") {
            previewImages(event.target);
        }

        if (id === "reduceMotion") {
            const enabled = event.target.checked;

            document.body.classList.toggle(
                "reduce-motion",
                enabled
            );

            try {
                localStorage.setItem(
                    "roadwatch.reduceMotion",
                    String(enabled)
                );
            } catch (_) {}
        }
    });

    window.addEventListener("hashchange", render);

    window.addEventListener(
        "civic-auth-changed",
        () => {
            updateSession();

            if (!Auth.isSignedIn()) {
                state.reports = [];
                state.hasMore = false;
                render();
            }
        }
    );


    /* =====================================================
       INITIALISATION
       ===================================================== */

    async function initialise() {
        try {
            if (
                localStorage.getItem(
                    "roadwatch.reduceMotion"
                ) === "true"
            ) {
                document.body.classList.add("reduce-motion");
            }
        } catch (_) {}

        if (
            !window.CIVIC_CONFIG ||
            !window.Auth ||
            !window.API
        ) {
            errorPage(new Error(
                "Required configuration or application modules are missing."
            ));

            return;
        }

        if (Auth.isSignedIn()) {
            try {
                await Auth.token();
            } catch (_) {
                await Auth.signOut();
            }
        }

        updateSession();

        await render();

        setInterval(refreshDashboard, 30000);

        console.info("RoadWatch 2.0 initialised.");
    }

    initialise();

})();
