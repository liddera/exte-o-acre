// ============================================================================
// SEFAZ ACRE PRO - POPUP LOCAL (SEM LICENÇA / SEM AUTENTICAÇÃO)
// ============================================================================

const CONFIG_KEYS = {
    settingsKey: 'sefaz_user_settings'
};

// Elementos do DOM - Settings
const downloadSpeed   = document.getElementById('download-speed');
const autoRetry       = document.getElementById('auto-retry');
const maxRetries      = document.getElementById('max-retries');
const enableNotif     = document.getElementById('enable-notifications');
const enableSounds    = document.getElementById('enable-sounds');
const saveSettingsBtn = document.getElementById('save-settings');

// ============================================================================
// TABS
// ============================================================================

function initTabs() {
    document.querySelectorAll('.tab').forEach(tab => {
        tab.addEventListener('click', () => {
            const targetTab = tab.dataset.tab;
            document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            tab.classList.add('active');
            document.getElementById(`tab-${targetTab}`).classList.add('active');
        });
    });
}

// ============================================================================
// CONFIGURAÇÕES
// ============================================================================

function loadSettings() {
    chrome.storage.local.get([CONFIG_KEYS.settingsKey], (result) => {
        if (result[CONFIG_KEYS.settingsKey]) {
            const s = result[CONFIG_KEYS.settingsKey];
            if (downloadSpeed)  downloadSpeed.value      = s.downloadSpeed || 'normal';
            if (autoRetry)      autoRetry.checked         = s.autoRetry !== false;
            if (maxRetries)     maxRetries.value           = s.maxRetries || 3;
            if (enableNotif)    enableNotif.checked        = s.enableNotifications !== false;
            if (enableSounds)   enableSounds.checked       = s.enableSounds !== false;
        }
    });
}

function saveSettings() {
    const settings = {
        downloadSpeed:       downloadSpeed  ? downloadSpeed.value          : 'normal',
        autoRetry:           autoRetry      ? autoRetry.checked            : true,
        maxRetries:          maxRetries     ? parseInt(maxRetries.value)   : 3,
        enableNotifications: enableNotif    ? enableNotif.checked          : true,
        enableSounds:        enableSounds   ? enableSounds.checked         : true
    };
    chrome.storage.local.set({ [CONFIG_KEYS.settingsKey]: settings }, () => {
        showSuccess('✅ Configurações salvas com sucesso!');
        if (saveSettingsBtn) {
            saveSettingsBtn.style.transform = 'scale(0.95)';
            setTimeout(() => saveSettingsBtn.style.transform = 'scale(1)', 150);
        }
    });
}

// ============================================================================
// FEEDBACK
// ============================================================================

function showSuccess(message) {
    const el = document.getElementById('success-msg');
    if (!el) return;
    el.textContent = message;
    el.style.display = 'block';
    setTimeout(() => el.style.display = 'none', 3000);
}

// ============================================================================
// INIT
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    loadSettings();

    if (saveSettingsBtn) {
        saveSettingsBtn.addEventListener('click', saveSettings);
    }

    if (downloadSpeed) {
        downloadSpeed.addEventListener('change', () => {
            const names = { fast: 'Rápido', normal: 'Normal', conservative: 'Conservador' };
            showSuccess(`⚡ Velocidade: ${names[downloadSpeed.value]}`);
        });
    }

    // Fade-in suave
    document.body.style.opacity = '0';
    setTimeout(() => {
        document.body.style.transition = 'opacity 0.3s ease';
        document.body.style.opacity = '1';
    }, 50);
});

console.log('%c🚀 SEFAZ Acre Pro - Versão Local', 'font-size: 14px; font-weight: bold; color: #00e5a0;');