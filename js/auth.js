import { apiFetch } from "./api.js";

const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const errorBox = document.getElementById("auth-error");

function showError(msg) {
  if (!errorBox) return;
  errorBox.textContent = msg;
  errorBox.style.display = "block";
}

if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.style.display = "none";
    const btn = document.getElementById("login-submit");
    btn.disabled = true;
    btn.textContent = "Signing in...";

    try {
      const identifier = document.getElementById("login-identifier").value.trim();
      const password = document.getElementById("login-password").value;
      await apiFetch("/api/auth/login/", {
        method: "POST",
        body: JSON.stringify({ email: identifier, password }),
      });
      window.location.href = "index.html";
    } catch (err) {
      showError(err.message || "Invalid email or password.");
      btn.disabled = false;
      btn.textContent = "Sign In";
    }
  });
}

if (registerForm) {
  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.style.display = "none";
    const btn = document.getElementById("register-submit");
    btn.disabled = true;
    btn.textContent = "Creating account...";

    try {
      const payload = {
        first_name: document.getElementById("reg-first-name").value.trim(),
        last_name: document.getElementById("reg-last-name").value.trim(),
        username: document.getElementById("reg-username").value.trim(),
        email: document.getElementById("reg-email").value.trim(),
        password: document.getElementById("reg-password").value,
      };
      await apiFetch("/api/auth/register/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      window.location.href = "index.html";
    } catch (err) {
      showError(err.message || "Registration failed.");
      btn.disabled = false;
      btn.textContent = "Create Account";
    }
  });
}
