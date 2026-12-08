(function initComicMakerAuth() {
"use strict";

const SUPABASE_URL = "https://fwnayovvcdqrxtlkpevf.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_f6C3gJADK09aDHR5kauSsQ_AYGTKHLY";
const ALLOWED_EMAIL = "ferdinandofiorentino93@gmail.com";
const supabaseClient = window.supabase?.createClient
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: true, persistSession: false, detectSessionInUrl: true }
    })
  : null;

const $ = (selector) => document.querySelector(selector);
const gate = $("#authGate");
const appShell = document.querySelector(".app-shell");
const loginPanel = $("#authLoginPanel");
const recoveryPanel = $("#authRecoveryPanel");
const loginForm = $("#authLoginForm");
const recoveryForm = $("#authRecoveryForm");
const loginButton = $("#authLoginButton");
const recoveryButton = $("#authSavePassword");
const status = $("#authStatus");

function setStatus(message, kind = "") {
  status.textContent = message;
  status.className = "auth-status" + (kind ? " " + kind : "");
}

if (!supabaseClient) {
  setStatus("Servizio di accesso non caricato. Controlla la connessione e ricarica la pagina.", "error");
  loginButton.disabled = true;
  $("#authForgotPassword").disabled = true;
} else {
function showLogin() {
  recoveryPanel.hidden = true;
  loginPanel.hidden = false;
  $("#authPassword").value = "";
  setStatus("Accedi con il tuo account personale.");
}
function showRecovery() {
  gate.hidden = false;
  appShell.hidden = true;
  loginPanel.hidden = true;
  recoveryPanel.hidden = false;
  setStatus("Inserisci e conferma la nuova password.");
}
function lockApp(message = "Effettua l'accesso per continuare.") {
  gate.hidden = false;
  appShell.hidden = true;
  $("#authPassword").value = "";
  showLogin();
  if (message) setStatus(message);
}
function unlockApp(user) {
  gate.hidden = true;
  appShell.hidden = false;
  $("#authUserLabel").textContent = user.email || ALLOWED_EMAIL;
}
async function signOutAndLock(message) {
  try { await supabaseClient.auth.signOut({ scope: "local" }); } catch (_) {}
  lockApp(message);
}
async function verifyAuthorizedUser(user) {
  if (!user || String(user.email || "").toLowerCase() !== ALLOWED_EMAIL) {
    await signOutAndLock("Questo account non è autorizzato a usare Comic-Maker.");
    return false;
  }
  const { data, error } = await supabaseClient
    .from("comic_maker_access")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) {
    console.error("Verifica autorizzazione Comic-Maker:", error);
    await signOutAndLock("Non è stato possibile verificare l'autorizzazione. Controlla la connessione e riprova.");
    return false;
  }
  if (!data || data.user_id !== user.id) {
    await signOutAndLock("Account non autorizzato. L'accesso è riservato all'utente proprietario.");
    return false;
  }
  unlockApp(user);
  return true;
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = $("#authPassword").value;
  if (!password) return setStatus("Inserisci la password.", "error");
  loginButton.disabled = true;
  loginButton.textContent = "Verifica in corso…";
  setStatus("Controllo delle credenziali…");
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email: ALLOWED_EMAIL, password });
    if (error) return setStatus("Accesso non riuscito. Controlla la password e riprova.", "error");
    const allowed = await verifyAuthorizedUser(data.user);
    if (allowed) setStatus("Accesso autorizzato.", "success");
  } catch (error) {
    console.error(error);
    setStatus("Connessione non disponibile. Riprova quando sei online.", "error");
  } finally {
    loginButton.disabled = false;
    loginButton.innerHTML = 'Accedi a Comic-Maker <span aria-hidden="true">→</span>';
  }
});

$("#authForgotPassword").addEventListener("click", async () => {
  const button = $("#authForgotPassword");
  button.disabled = true;
  setStatus("Invio del link di recupero…");
  try {
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await supabaseClient.auth.resetPasswordForEmail(ALLOWED_EMAIL, { redirectTo });
    if (error) {
      console.error("Recupero password:", error);
      setStatus("Il recupero non è configurato per questo indirizzo web. Nel progetto Supabase va autorizzato il redirect di Comic-Maker.", "error");
    } else {
      setStatus("Se l'account è attivo, riceverai un'email con il link di recupero.", "success");
    }
  } catch (error) {
    console.error(error);
    setStatus("Non è stato possibile inviare l'email di recupero.", "error");
  } finally {
    button.disabled = false;
  }
});

recoveryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = $("#authNewPassword").value;
  const confirmPassword = $("#authConfirmPassword").value;
  if (password.length < 8) return setStatus("La password deve contenere almeno 8 caratteri.", "error");
  if (password !== confirmPassword) return setStatus("Le due password non coincidono.", "error");
  recoveryButton.disabled = true;
  recoveryButton.textContent = "Salvataggio…";
  try {
    const { error } = await supabaseClient.auth.updateUser({ password });
    if (error) return setStatus("Non è stato possibile aggiornare la password. Richiedi un nuovo link di recupero.", "error");
    const { data, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !data.user) return signOutAndLock("Password aggiornata. Accedi con la nuova password.");
    const allowed = await verifyAuthorizedUser(data.user);
    if (allowed) setStatus("Password aggiornata. Accesso autorizzato.", "success");
  } catch (error) {
    console.error(error);
    setStatus("Errore durante l'aggiornamento della password.", "error");
  } finally {
    recoveryButton.disabled = false;
    recoveryButton.innerHTML = 'Salva nuova password <span aria-hidden="true">→</span>';
  }
});

$("#authLogoutButton").addEventListener("click", async () => {
  await signOutAndLock("Hai effettuato la disconnessione.");
});

supabaseClient.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") lockApp("Hai effettuato la disconnessione.");
  else if (event === "PASSWORD_RECOVERY") showRecovery();
});

(async function initAuth() {
  lockApp("Verifica dell'accesso in corso…");
  const params = new URLSearchParams(window.location.hash.slice(1));
  const isRecovery = params.get("type") === "recovery";
  try {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    if (isRecovery && data.session?.user) {
      showRecovery();
    } else if (data.session?.user) {
      await verifyAuthorizedUser(data.session.user);
    } else {
      lockApp("Accedi con il tuo account personale.");
      if (isRecovery) setStatus("Il link di recupero non è valido o è scaduto. Richiedine uno nuovo.", "error");
    }
  } catch (error) {
    console.error("Avvio autenticazione Comic-Maker:", error);
    if (isRecovery) {
      showRecovery();
      setStatus("Non è stato possibile verificare il link. Richiedine uno nuovo.", "error");
    } else {
      lockApp("Impossibile verificare la sessione. Controlla la connessione e ricarica la pagina.");
    }
  }
})();

}
})();
