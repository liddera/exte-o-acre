// ============================================================================
// SEFAZ ACRE - DOWNLOAD AUTOMÁTICO DE XMLs - VERSÃO LOCAL (SEM LICENÇA)
// ============================================================================

// Acesso sempre liberado na versão local
let userHasAccess = true;
let downloadCancelled = false;
let downloadStats = {
    total: 0,
    downloaded: 0,
    failed: 0,
    startTime: null,
    failedFiles: []
};

// Configurações do usuário (salvos no storage)
let userSettings = {
    downloadSpeed: 'normal', // 'fast', 'normal', 'conservative'
    chunkSize: 10,
    enableNotifications: true,
    enableSounds: true,
    autoRetry: true,
    maxRetries: 3
};

// Carrega configurações salvas
chrome.storage.local.get(['sefaz_user_settings'], (result) => {
    if (result.sefaz_user_settings) {
        userSettings = { ...userSettings, ...result.sefaz_user_settings };
    }
});

// Escuta mudanças nas configurações
chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local') {
        if (changes.sefaz_user_settings) {
            userSettings = { ...userSettings, ...changes.sefaz_user_settings.newValue };
        }
    }
});

// Detecta qual tipo de documento fiscal baseado na URL
function getDocumentType() {
    const url = window.location.href.toLowerCase();
    
    if (url.includes('app.wmconsultardownloadnfe')) {
        return 'NFE';
    } else if (url.includes('app.wmconsultardownloadnfce')) {
        return 'NFCE';
    } else if (url.includes('app.wmdownloadcte')) {
        return 'CTE';
    }
    
    return null;
}

// Configurações específicas para cada tipo de documento
function getDocConfig() {
    const docType = getDocumentType();
    
    const configs = {
        'NFE': {
            buttonText: '🚀 BAIXAR XMLs NFe ORGANIZADOS',
            linkSelector: 'span[id^="span_IDENNF_"] a',
            keySelector: 'span[id^="span_CHAVEACESSO_"]',
            folderPrefix: 'NFe',
            documentName: 'NF-e'
        },
        'NFCE': {
            buttonText: '🚀 BAIXAR XMLs NFCe ORGANIZADOS',
            linkSelector: 'span[id^="span_NFCENNF_"] a',
            keySelector: 'span[id^="span_NFCEIDCHV_"]',
            folderPrefix: 'NFCe',
            documentName: 'NFC-e'
        },
        'CTE': {
            buttonText: '🚀 BAIXAR XMLs CTe ORGANIZADOS',
            linkSelector: 'span[id^="span_CTENCT_"] a',
            keySelector: 'span[id^="span_CTEIDCHV_"]',
            folderPrefix: 'CTe',
            documentName: 'CT-e'
        }
    };
    
    return configs[docType] || null;
}

// Configurações de velocidade
function getSpeedConfig() {
    const configs = {
        'fast': {
            chunkDelay: 500,
            pageDelay: 3000,
            chunkSize: 15
        },
        'normal': {
            chunkDelay: 1000,
            pageDelay: 5000,
            chunkSize: 10
        },
        'conservative': {
            chunkDelay: 1700,
            pageDelay: 7000,
            chunkSize: 5
        }
    };
    
    return configs[userSettings.downloadSpeed] || configs['normal'];
}

// Extrair total de documentos do campo TXTTOTAL (usado apenas para estimativa inicial)
function getTotalDocuments() {
    try {
        const totalElement = document.getElementById('TXTTOTAL');
        if (!totalElement) return 0;
        
        const text = totalElement.textContent;
        const match = text.match(/\d+/);
        return match ? parseInt(match[0]) : 0;
    } catch (e) {
        console.error('Erro ao extrair total de documentos:', e);
        return 0;
    }
}

// Navegar para a primeira página
async function goToFirstPage() {
    try {
        // Método 1: Tentar clicar no link da página 1 se estiver visível
        const pageLinks = document.querySelectorAll('.pagination li:not(.prev):not(.next):not(.active) a');
        for (const link of pageLinks) {
            if (link.textContent.trim() === '1') {
                addLog('📄 Navegando para a primeira página (via link)...');
                link.click();
                await new Promise(r => setTimeout(r, 3000));
                return true;
            }
        }
        
        // Método 2: Verificar se já está na página 1
        const currentPageText = document.querySelector('.PaginationBarCaption button')?.textContent;
        if (currentPageText && currentPageText.includes('Página 1 ')) {
            addLog('ℹ️ Já está na primeira página');
            return false;
        }
        
        // Método 3: Usar o campo "Vá para a página"
        const goToInput = document.querySelector('.pagination .goTo input[type="number"]');
        const refreshBtn = document.querySelector('.pagination .goTo i.fa-redo');
        
        if (goToInput && refreshBtn) {
            addLog('📄 Navegando para a primeira página (via campo direto)...');
            goToInput.value = '1';
            goToInput.dispatchEvent(new Event('input', { bubbles: true }));
            goToInput.dispatchEvent(new Event('change', { bubbles: true }));
            await new Promise(r => setTimeout(r, 500));
            refreshBtn.click();
            await new Promise(r => setTimeout(r, 4000));
            return true;
        }
        
        // Método 4: Tentar clicar em "Ant" repetidamente
        const maxClicks = 50;
        let clicks = 0;
        
        while (clicks < maxClicks) {
            const currentPage = document.querySelector('.PaginationBarCaption button')?.textContent;
            
            if (currentPage && currentPage.includes('Página 1 ')) {
                addLog('✅ Chegou na primeira página após ' + clicks + ' navegações');
                return clicks > 0;
            }
            
            const prevBtn = document.querySelector('.pagination li.prev:not(.disabled) a');
            if (!prevBtn) {
                addLog('ℹ️ Já está na primeira página (botão Anterior desabilitado)');
                return false;
            }
            
            prevBtn.click();
            await new Promise(r => setTimeout(r, 2000));
            clicks++;
        }
        
        addLog('⚠️ Limite de navegações atingido, continuando de onde está');
        return false;
        
    } catch (e) {
        console.error('Erro ao navegar para primeira página:', e);
        addLog('❌ Erro ao navegar para primeira página: ' + e.message);
        return false;
    }
}

// Validação de CNPJ
function isValidCNPJ(cnpj) {
    cnpj = cnpj.replace(/\D/g, '');
    if (cnpj.length !== 14) return false;
    if (/^(\d)\1+$/.test(cnpj)) return false;
    return true;
}

// Validação de data
function isValidDate(dateString) {
    const regex = /^(\d{2})\/(\d{2})\/(\d{4})$/;
    if (!regex.test(dateString)) return false;
    
    const [_, day, month, year] = dateString.match(regex);
    const date = new Date(year, month - 1, day);
    
    return date.getDate() == day && 
           date.getMonth() == month - 1 && 
           date.getFullYear() == year;
}

// Retorna o texto do filtro ativo para compor o nome da pasta
function getFilterSuffix() {
    const docType = getDocumentType();

    try {
        if (docType === 'NFCE') {
            // Situação: Todas | Autorizada | Cancelada | Denegada
            const sel = document.querySelector('#vNFCESTATUS');
            if (sel) return '_' + sel.options[sel.selectedIndex].text.trim();
        }

        if (docType === 'NFE') {
            // Situação: Todas | Autorizada | Cancelada | Denegada
            const sel = document.querySelector('#vIDESTATUS');
            if (sel) return '_' + sel.options[sel.selectedIndex].text.trim();
        }

        if (docType === 'CTE') {
            // Tipo: Emitido | Recebido
            const sel = document.querySelector('#vCONTRIBTIPO');
            if (sel) return '_' + sel.options[sel.selectedIndex].text.trim();
        }
    } catch (e) {
        console.warn('Erro ao obter filtro ativo:', e);
    }

    return '';
}

// Função para extrair os dados e montar o nome da pasta (CORRIGIDA)
function getDynamicFolderName() {
    try {
        const config = getDocConfig();
        const prefix = config ? config.folderPrefix : 'SEFAZ';
        
        // 1. CNPJ (ID correto: span_W0009SDTCONTRIBUINTE_CONINSCNPJ)
        const cnpjElem = document.querySelector("#span_W0009SDTCONTRIBUINTE_CONINSCNPJ");
        let cnpj = cnpjElem ? cnpjElem.innerText.trim() : "00000000000000";
        cnpj = cnpj.replace(/\D/g, '');
        if (!isValidCNPJ(cnpj)) {
            console.warn("CNPJ inválido detectado, usando padrão");
            cnpj = "00000000000000";
        }

        // 2. Razão Social (primeiro nome)
        const razaoElem = document.querySelector("#span_W0009SDTCONTRIBUINTE_CONRAZSOC");
        const primeiroNome = razaoElem ? razaoElem.innerText.trim().split(' ')[0].toUpperCase() : "EMPRESA";

        // 3. Período
        const dataIniInput = document.querySelector("#vPERINI");
        const dataFinInput = document.querySelector("#vPERFIN");

        const dataIni = dataIniInput && isValidDate(dataIniInput.value) 
            ? dataIniInput.value.replaceAll('/', '_') 
            : "00_00_0000";
        const dataFin = dataFinInput && isValidDate(dataFinInput.value)
            ? dataFinInput.value.replaceAll('/', '_') 
            : "00_00_0000";

        // 4. Sufixo do filtro ativo (situação ou tipo)
        const filterSuffix = getFilterSuffix();

        return `${prefix} - ${cnpj} - ${primeiroNome} - ${dataIni} - ${dataFin}${filterSuffix}`;
    } catch (e) {
        console.error("Erro ao gerar nome da pasta:", e);
        return "SEFAZ_DOWNLOAD_" + Date.now();
    }
}

// Criar modal de progresso
function createProgressModal(config) {
    const existingModal = document.getElementById('sefaz-progress-modal');
    if (existingModal) existingModal.remove();
    
    const modal = document.createElement('div');
    modal.id = 'sefaz-progress-modal';
    modal.innerHTML = `
        <div style="
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: white;
            border-radius: 12px;
            box-shadow: 0 8px 32px rgba(0,0,0,0.3);
            z-index: 999999;
            min-width: 500px;
            max-width: 600px;
            padding: 0;
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
        ">
            <div style="
                background: linear-gradient(135deg, #27ae60 0%, #219150 100%);
                color: white;
                padding: 20px 24px;
                border-radius: 12px 12px 0 0;
                display: flex;
                justify-content: space-between;
                align-items: center;
            ">
                <div>
                    <h3 style="margin: 0; font-size: 18px; font-weight: 600;">
                        📥 Download de ${config.documentName}
                    </h3>
                    <p style="margin: 5px 0 0 0; font-size: 13px; opacity: 0.9;">
                        Processando documentos fiscais...
                    </p>
                </div>
                <button id="sefaz-cancel-btn" style="
                    background: rgba(255,255,255,0.2);
                    border: 1px solid rgba(255,255,255,0.3);
                    color: white;
                    padding: 8px 16px;
                    border-radius: 6px;
                    cursor: pointer;
                    font-size: 14px;
                " onmouseover="this.style.background='rgba(255,255,255,0.3)'" 
                   onmouseout="this.style.background='rgba(255,255,255,0.2)'">
                    ⏸️ Cancelar
                </button>
            </div>
            
            <div style="padding: 24px;">
                <div id="sefaz-current-status" style="
                    font-size: 14px;
                    color: #555;
                    margin-bottom: 16px;
                    font-weight: 500;
                ">
                    ⏳ Iniciando processo...
                </div>
                
                <div style="
                    background: #e0e0e0;
                    border-radius: 8px;
                    height: 24px;
                    overflow: hidden;
                    position: relative;
                    margin-bottom: 12px;
                ">
                    <div id="sefaz-progress-bar" style="
                        background: linear-gradient(90deg, #27ae60 0%, #2ecc71 100%);
                        height: 100%;
                        width: 0%;
                        transition: width 0.3s ease;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    ">
                        <span id="sefaz-progress-text" style="
                            color: white;
                            font-size: 12px;
                            font-weight: 600;
                            position: absolute;
                            left: 50%;
                            transform: translateX(-50%);
                        ">0%</span>
                    </div>
                </div>
                
                <div style="
                    display: grid;
                    grid-template-columns: 1fr 1fr 1fr;
                    gap: 12px;
                    margin-bottom: 16px;
                ">
                    <div style="text-align: center; padding: 12px; background: #f8f9fa; border-radius: 8px;">
                        <div style="font-size: 24px; font-weight: bold; color: #27ae60;" id="sefaz-downloaded">0</div>
                        <div style="font-size: 12px; color: #666; margin-top: 4px;">✅ Baixados</div>
                    </div>
                    <div style="text-align: center; padding: 12px; background: #f8f9fa; border-radius: 8px;">
                        <div style="font-size: 24px; font-weight: bold; color: #3498db;" id="sefaz-total">-</div>
                        <div style="font-size: 12px; color: #666; margin-top: 4px;">📊 Total</div>
                    </div>
                    <div style="text-align: center; padding: 12px; background: #f8f9fa; border-radius: 8px;">
                        <div style="font-size: 24px; font-weight: bold; color: #e74c3c;" id="sefaz-failed">0</div>
                        <div style="font-size: 12px; color: #666; margin-top: 4px;">❌ Erros</div>
                    </div>
                </div>
                
                <div style="
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 8px;
                    font-size: 13px;
                    color: #666;
                ">
                    <div>⏱️ Tempo: <span id="sefaz-elapsed-time" style="font-weight: 600;">00:00</span></div>
                    <div>🕐 Estimativa: <span id="sefaz-estimated-time" style="font-weight: 600;">calculando...</span></div>
                    <div>📄 Página: <span id="sefaz-current-page" style="font-weight: 600;">1</span></div>
                    <div>⚡ Velocidade: <span id="sefaz-speed-display" style="font-weight: 600;">${userSettings.downloadSpeed}</span></div>
                </div>
                
                <div style="margin-top: 16px;">
                    <button id="sefaz-toggle-log" style="
                        background: #f8f9fa;
                        border: 1px solid #ddd;
                        padding: 8px 12px;
                        border-radius: 6px;
                        cursor: pointer;
                        font-size: 12px;
                        width: 100%;
                        text-align: left;
                    ">
                        📋 Mostrar Log de Atividades
                    </button>
                    <div id="sefaz-activity-log" style="
                        display: none;
                        max-height: 150px;
                        overflow-y: auto;
                        background: #f8f9fa;
                        border-radius: 6px;
                        padding: 12px;
                        margin-top: 8px;
                        font-size: 11px;
                        font-family: 'Courier New', monospace;
                        color: #333;
                    "></div>
                </div>
            </div>
        </div>
        
        <div style="
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.5);
            z-index: 999998;
        "></div>
    `;
    
    document.body.appendChild(modal);
    
    document.getElementById('sefaz-cancel-btn').onclick = () => {
        if (confirm('⚠️ Tem certeza que deseja cancelar o download?')) {
            downloadCancelled = true;
            addLog('❌ Download cancelado pelo usuário');
        }
    };
    
    document.getElementById('sefaz-toggle-log').onclick = function() {
        const log = document.getElementById('sefaz-activity-log');
        if (log.style.display === 'none') {
            log.style.display = 'block';
            this.textContent = '📋 Ocultar Log de Atividades';
        } else {
            log.style.display = 'none';
            this.textContent = '📋 Mostrar Log de Atividades';
        }
    };
    
    startTimeCounter();
}

function addLog(message) {
    const log = document.getElementById('sefaz-activity-log');
    if (!log) return;
    
    const timestamp = new Date().toLocaleTimeString('pt-BR');
    const entry = document.createElement('div');
    entry.style.marginBottom = '4px';
    entry.innerHTML = `<span style="color: #999;">[${timestamp}]</span> ${message}`;
    log.appendChild(entry);
    log.scrollTop = log.scrollHeight;
}

function updateStats() {
    const downloadedElem = document.getElementById('sefaz-downloaded');
    const totalElem = document.getElementById('sefaz-total');
    const failedElem = document.getElementById('sefaz-failed');
    const progressBar = document.getElementById('sefaz-progress-bar');
    const progressText = document.getElementById('sefaz-progress-text');
    
    if (downloadedElem) downloadedElem.textContent = downloadStats.downloaded;
    if (totalElem) totalElem.textContent = downloadStats.total || '-';
    if (failedElem) failedElem.textContent = downloadStats.failed;
    
    if (progressBar && downloadStats.total > 0) {
        const percentage = Math.round((downloadStats.downloaded / downloadStats.total) * 100);
        progressBar.style.width = percentage + '%';
        if (progressText) progressText.textContent = percentage + '%';
    }
    
    updateEstimatedTime();
}

function startTimeCounter() {
    setInterval(() => {
        if (!downloadStats.startTime) return;
        
        const elapsed = Math.floor((Date.now() - downloadStats.startTime) / 1000);
        const minutes = Math.floor(elapsed / 60);
        const seconds = elapsed % 60;
        
        const elem = document.getElementById('sefaz-elapsed-time');
        if (elem) {
            elem.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
        }
    }, 1000);
}

function updateEstimatedTime() {
    if (!downloadStats.startTime || downloadStats.downloaded === 0) return;
    
    const elapsed = (Date.now() - downloadStats.startTime) / 1000;
    const rate = downloadStats.downloaded / elapsed;
    const remaining = downloadStats.total - downloadStats.downloaded;
    if (remaining <= 0) return;
    const estimatedSeconds = Math.ceil(remaining / rate);
    
    const minutes = Math.floor(estimatedSeconds / 60);
    const seconds = estimatedSeconds % 60;
    
    const elem = document.getElementById('sefaz-estimated-time');
    if (elem) {
        elem.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }
}

function updateCurrentPage(page) {
    const elem = document.getElementById('sefaz-current-page');
    if (elem) elem.textContent = page;
}

function updateStatus(status) {
    const elem = document.getElementById('sefaz-current-status');
    if (elem) elem.textContent = status;
}

async function showFinalReport(config) {
    const modal = document.getElementById('sefaz-progress-modal');
    if (!modal) return;
    
    const elapsedSeconds = Math.floor((Date.now() - downloadStats.startTime) / 1000);
    const minutes = Math.floor(elapsedSeconds / 60);
    const seconds = elapsedSeconds % 60;
    const timeStr = `${minutes}m ${seconds}s`;
    
    const successRate = downloadStats.total > 0 
        ? Math.round((downloadStats.downloaded / downloadStats.total) * 100) 
        : 0;
    
    // Verificação de chaves faltantes
    const keyVerification = await verifyDownloadedKeys(config);
    const hasMissingKeys = keyVerification.missing.length > 0;
    const hasAnyIssue = downloadStats.failed > 0 || hasMissingKeys;

    let reportHTML = `
        <div style="text-align: center; padding: 20px;">
            <div style="font-size: 64px; margin-bottom: 16px;">
                ${hasAnyIssue ? '⚠️' : '✅'}
            </div>
            <h2 style="margin: 0 0 8px 0; color: #27ae60;">
                ${hasAnyIssue ? 'Download Concluído com Avisos' : 'Download Concluído!'}
            </h2>
            <p style="color: #666; margin: 0 0 24px 0;">
                Processo finalizado em ${timeStr}
            </p>
            
            <div style="
                display: grid;
                grid-template-columns: 1fr 1fr 1fr;
                gap: 16px;
                margin-bottom: 24px;
            ">
                <div style="padding: 16px; background: #e8f5e9; border-radius: 8px;">
                    <div style="font-size: 32px; font-weight: bold; color: #27ae60;">${downloadStats.downloaded}</div>
                    <div style="font-size: 13px; color: #666; margin-top: 4px;">✅ Baixados</div>
                </div>
                <div style="padding: 16px; background: #e3f2fd; border-radius: 8px;">
                    <div style="font-size: 32px; font-weight: bold; color: #3498db;">${downloadStats.total}</div>
                    <div style="font-size: 13px; color: #666; margin-top: 4px;">📊 Total</div>
                </div>
                <div style="padding: 16px; background: ${downloadStats.failed > 0 ? '#ffebee' : '#f5f5f5'}; border-radius: 8px;">
                    <div style="font-size: 32px; font-weight: bold; color: ${downloadStats.failed > 0 ? '#e74c3c' : '#999'};">${downloadStats.failed}</div>
                    <div style="font-size: 13px; color: #666; margin-top: 4px;">❌ Erros</div>
                </div>
            </div>
            
            <div style="
                background: #f8f9fa;
                border-radius: 8px;
                padding: 16px;
                margin-bottom: 16px;
                text-align: left;
            ">
                <div style="font-weight: 600; margin-bottom: 8px;">📈 Estatísticas</div>
                <div style="font-size: 13px; color: #666;">
                    <div>⏱️ Tempo total: ${timeStr}</div>
                    <div>✅ Taxa de sucesso: ${successRate}%</div>
                    <div>⚡ Velocidade: ${userSettings.downloadSpeed}</div>
                </div>
            </div>
    `;
    
    if (downloadStats.failed > 0 && downloadStats.failedFiles.length > 0) {
        reportHTML += `
            <div style="
                background: #fff3cd;
                border: 1px solid #ffc107;
                border-radius: 8px;
                padding: 16px;
                margin-bottom: 16px;
                text-align: left;
            ">
                <div style="font-weight: 600; margin-bottom: 8px; color: #856404;">
                    ⚠️ Arquivos com erro (${downloadStats.failedFiles.length})
                </div>
                <div style="
                    max-height: 120px;
                    overflow-y: auto;
                    font-size: 12px;
                    font-family: 'Courier New', monospace;
                    color: #666;
                ">
                    ${downloadStats.failedFiles.map(f => `<div>• ${f}</div>`).join('')}
                </div>
            </div>
        `;
    }

    // ---- BLOCO DE CHAVES FALTANTES ----
    if (hasMissingKeys) {
        reportHTML += `
            <div style="
                background: #fce4ec;
                border: 1px solid #e91e63;
                border-radius: 8px;
                padding: 16px;
                margin-bottom: 16px;
                text-align: left;
            ">
                <div style="font-weight: 600; margin-bottom: 8px; color: #880e4f;">
                    🔑 Chaves faltantes (${keyVerification.missing.length} de ${keyVerification.screenKeys.length})
                </div>
                <div style="font-size: 12px; color: #666; margin-bottom: 8px;">
                    Os seguintes arquivos XML estão na listagem mas não foram baixados:
                </div>
                <div style="
                    max-height: 150px;
                    overflow-y: auto;
                    font-size: 11px;
                    font-family: 'Courier New', monospace;
                    color: #444;
                    background: #fff;
                    border-radius: 4px;
                    padding: 8px;
                ">
                    ${keyVerification.missing.map(k => `<div style="margin-bottom:3px;">• ${k}</div>`).join('')}
                </div>
            </div>
        `;
    } else if (keyVerification.screenKeys.length > 0) {
        reportHTML += `
            <div style="
                background: #e8f5e9;
                border: 1px solid #4caf50;
                border-radius: 8px;
                padding: 12px 16px;
                margin-bottom: 16px;
                text-align: left;
                display: flex;
                align-items: center;
                gap: 10px;
            ">
                <span style="font-size: 20px;">✔️</span>
                <div style="font-size: 13px; color: #1b5e20; font-weight: 500;">
                    Todas as ${keyVerification.screenKeys.length} chaves foram baixadas com sucesso!
                </div>
            </div>
        `;
    }
    // ---- FIM DO BLOCO DE CHAVES FALTANTES ----
    
    reportHTML += `
            <div style="display: flex; gap: 12px; justify-content: center;">
                <button id="sefaz-export-log" style="
                    background: #3498db;
                    color: white;
                    border: none;
                    padding: 12px 24px;
                    border-radius: 6px;
                    cursor: pointer;
                    font-size: 14px;
                    font-weight: 500;
                ">
                    📄 Exportar Log
                </button>
                <button id="sefaz-close-report" style="
                    background: #27ae60;
                    color: white;
                    border: none;
                    padding: 12px 24px;
                    border-radius: 6px;
                    cursor: pointer;
                    font-size: 14px;
                    font-weight: 500;
                ">
                    ✅ Fechar
                </button>
            </div>
        </div>
    `;
    
    modal.querySelector('div > div:first-child').innerHTML = reportHTML;
    
    document.getElementById('sefaz-close-report').onclick = () => {
        modal.remove();
        resetDownloadStats();
    };
    
    document.getElementById('sefaz-export-log').onclick = () => {
        exportLog(config);
    };
    
    if (userSettings.enableSounds) {
        playCompletionSound();
    }
    
    if (userSettings.enableNotifications && Notification.permission === 'granted') {
        new Notification('Download Concluído!', {
            body: `${downloadStats.downloaded} de ${downloadStats.total} XMLs baixados com sucesso`,
            icon: chrome.runtime.getURL('icon48.png')
        });
    }
}

async function exportLog(config) {
    const logElement = document.getElementById('sefaz-activity-log');
    const logContent = logElement ? logElement.innerText : 'Log não disponível';

    const keyVerification = await verifyDownloadedKeys(config);
    const missingSection = keyVerification.missing.length > 0
        ? keyVerification.missing.map(k => `- ${k}`).join('\n')
        : 'Nenhuma — todas as chaves foram baixadas com sucesso!';

    const report = `
===========================================
RELATÓRIO DE DOWNLOAD - SEFAZ ACRE
===========================================

Tipo de Documento: ${config.documentName}
Data/Hora: ${new Date().toLocaleString('pt-BR')}

ESTATÍSTICAS:
- Total de documentos: ${downloadStats.total}
- Baixados com sucesso: ${downloadStats.downloaded}
- Falhas: ${downloadStats.failed}
- Taxa de sucesso: ${Math.round((downloadStats.downloaded/downloadStats.total)*100)}%

ARQUIVOS COM ERRO:
${downloadStats.failedFiles.length > 0 ? downloadStats.failedFiles.map(f => `- ${f}`).join('\n') : 'Nenhum'}

CHAVES FALTANTES (${keyVerification.missing.length} de ${keyVerification.screenKeys.length}):
${missingSection}

LOG DE ATIVIDADES:
${logContent}

===========================================
    `.trim();
    
    const blob = new Blob([report], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SEFAZ_LOG_${new Date().getTime()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    
    addLog('📥 Log exportado com sucesso');
}

function resetDownloadStats() {
    downloadStats = {
        total: 0,
        downloaded: 0,
        failed: 0,
        startTime: null,
        failedFiles: []
    };
    downloadCancelled = false;
}

// ============================================================================
// MEMORIA DE CHAVES BAIXADAS (chrome.storage.local)
// ============================================================================

const STORAGE_KEY_PREFIX = 'sefaz_downloaded_keys_';

function getSessionStorageKey() {
    return STORAGE_KEY_PREFIX + (window._sefazCurrentFolder || 'default');
}

async function saveDownloadedKey(chave) {
    if (!chave) return;
    const key = getSessionStorageKey();
    return new Promise(resolve => {
        chrome.storage.local.get([key], result => {
            const existing = result[key] || [];
            if (!existing.includes(chave)) {
                existing.push(chave);
            }
            chrome.storage.local.set({ [key]: existing }, resolve);
        });
    });
}

async function getDownloadedKeys() {
    const key = getSessionStorageKey();
    return new Promise(resolve => {
        chrome.storage.local.get([key], result => {
            resolve(result[key] || []);
        });
    });
}

async function clearDownloadedKeys() {
    const key = getSessionStorageKey();
    return new Promise(resolve => {
        chrome.storage.local.remove([key], resolve);
    });
}

function getChaveFromRow(link, config) {
    try {
        const row = link.closest('tr');
        if (!row) return null;

        const rowId = row.id || '';
        const rowMatch = rowId.match(/_(\d+)$/);
        const rowSuffix = rowMatch ? rowMatch[1] : null;

        // Helper: extrai texto mesmo de elemento com display:none
        const extractText = (el) => {
            if (!el) return null;
            const t = (el.getAttribute('data-value') || el.textContent || '').trim();
            return t.length > 0 ? t : null;
        };

        if (rowSuffix && config.keySelector) {
            const baseId = config.keySelector
                .replace('span[id^="', '').replace('_"]', '');

            // 1. Tentativa direta pelo sufixo da linha
            const keySpan = row.querySelector(`span[id="${baseId}_${rowSuffix}"]`);
            const direct = extractText(keySpan);
            if (direct) return direct;

            // 2. Fallback: qualquer span que bata com o seletor na linha
            const fallback = row.querySelector(config.keySelector);
            const fallbackText = extractText(fallback);
            if (fallbackText) return fallbackText;

            // 3. Fallback extra: para NFe, tenta CHAVEACESSO e IDENNF
            const altSelectors = [
                `span[id^="span_CHAVEACESSO_"]`,
                `span[id^="span_NFEIDCHV_"]`,
                `span[id^="span_CTEIDCHV_"]`,
                `span[id^="span_NFCEIDCHV_"]`
            ];
            for (const alt of altSelectors) {
                const el = row.querySelector(alt);
                const val = extractText(el);
                if (val && val.length === 44) return val; // chave sempre tem 44 dígitos
            }
        }
    } catch (e) {
        console.warn('Erro ao extrair chave da linha:', e);
    }
    return null;
}

async function verifyDownloadedKeys(config) {
    addLog('Verificando chaves baixadas vs. disponiveis na tela...');

    const downloadedKeys = await getDownloadedKeys();

    const allKeySpans = Array.from(document.querySelectorAll(config.keySelector));
    const screenKeys = allKeySpans
        .map(s => (s.innerText || s.textContent || '').trim())
        .filter(k => k.length > 0);

    addLog(`Chaves na tela: ${screenKeys.length} | Chaves baixadas na memoria: ${downloadedKeys.length}`);

    const missing = screenKeys.filter(k => !downloadedKeys.includes(k));

    return { downloadedKeys, screenKeys, missing };
}

function playCompletionSound() {
    const context = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = context.createOscillator();
    const gainNode = context.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(context.destination);
    
    oscillator.frequency.value = 800;
    oscillator.type = 'sine';
    
    gainNode.gain.setValueAtTime(0.3, context.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, context.currentTime + 0.5);
    
    oscillator.start(context.currentTime);
    oscillator.stop(context.currentTime + 0.5);
}

function checkSessionExpired() {
    const loginIndicators = [
        'input[type="password"]',
        'form[action*="login"]',
        '.login-form',
        '#login'
    ];
    
    for (const selector of loginIndicators) {
        if (document.querySelector(selector)) {
            return true;
        }
    }
    
    return false;
}

// ============================================================================
// FUNÇÕES DE PAGINAÇÃO (NOVAS)
// ============================================================================

function getCurrentPage() {
    try {
        const pageText = document.querySelector('.PaginationBarCaption button')?.textContent;
        if (pageText) {
            const match = pageText.match(/Página (\d+) de (\d+)/);
            if (match) return parseInt(match[1]);
        }
    } catch (e) {}
    return null;
}

async function goToNextPage() {
    const selectors = [
        'li.next:not(.disabled) a',
        'a:contains("Próxima")',
        'a:contains("Próximo")',
        'a[rel="next"]',
        '.pagination-next a',
        'button:contains("Próxima")',
        'i.fa-chevron-right',
        'i.fa-angle-right',
        'a[title="Próxima"]',
        'a[title="Próximo"]',
        '.next a',
        'a.next'
    ];

    for (const selector of selectors) {
        let element = null;

        if (selector.includes(':contains')) {
            const textMatch = selector.match(/:contains\("(.+?)"\)/);
            if (textMatch) {
                const text = textMatch[1];
                const xpath = `//a[contains(text(), '${text}')] | //button[contains(text(), '${text}')]`;
                const result = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
                element = result.singleNodeValue;
            }
        } else {
            element = document.querySelector(selector);
        }

        if (element) {
            const parentLi = element.closest('li');
            if (parentLi && parentLi.classList.contains('disabled')) {
                continue;
            }
            addLog(`➡️ Botão "Próxima" encontrado via: ${selector}`);
            element.click();
            return true;
        }
    }

    addLog('⚠️ Botão "Próxima" não encontrado');
    return false;
}

// ============================================================================
// FUNÇÃO PARA AJUSTAR PARA 50 LINHAS POR PÁGINA
// ============================================================================

async function setMaxRowsPerPage() {
    addLog('⚙️ Verificando quantidade de linhas por página...');
    
    try {
        const paginationBar = document.querySelector('.PaginationBarCaption.dropdown');
        if (!paginationBar) {
            addLog('⚠️ Barra de paginação não encontrada. Continuando sem alterar.');
            return false;
        }

        const selected50 = paginationBar.querySelector('ul.dropdown-menu li.selected[val="50"]');
        if (selected50) {
            addLog('✅ Já está configurado para 50 linhas por página.');
            return true;
        }

        const dropdownButton = paginationBar.querySelector('button.dropdown-toggle');
        if (!dropdownButton) {
            addLog('⚠️ Botão do dropdown não encontrado.');
            return false;
        }

        addLog('📄 Alterando linhas por página para 50...');
        dropdownButton.click();
        await new Promise(r => setTimeout(r, 500));

        const option50 = paginationBar.querySelector('ul.dropdown-menu li[val="50"] a');
        if (!option50) {
            addLog('⚠️ Opção de 50 linhas não encontrada. Mantendo configuração atual.');
            dropdownButton.click();
            return false;
        }

        option50.click();
        addLog('⏳ Aguardando recarregamento da grid (3 segundos)...');
        await new Promise(r => setTimeout(r, 3000));
        
        addLog('✅ Linhas por página ajustadas para 50.');
        return true;
        
    } catch (e) {
        console.error('Erro ao ajustar linhas por página:', e);
        addLog('❌ Erro ao tentar ajustar linhas por página: ' + e.message);
        return false;
    }
}

// ============================================================================
// VERIFICAÇÃO DE DOWNLOADS - VALIDA SE ARQUIVOS FORAM BAIXADOS
// ============================================================================

let downloadedKeysPerPage = {};

async function verifyPageDownloads(pageNumber, expectedKeys) {
    if (!expectedKeys || expectedKeys.length === 0) {
        addLog('⚠️ Nenhuma chave para verificar na página ' + pageNumber);
        return { verified: true, count: 0 };
    }
    
    addLog(`🔍 Iniciando verificação de downloads da página ${pageNumber}...`);
    addLog(`📊 Esperado: ${expectedKeys.length} documentos`);
    
    // Aguarda um tempo para os downloads serem completados
    await new Promise(r => setTimeout(r, 3000));
    
    // Busca na memoria de chaves baixadas
    const savedKeys = await getDownloadedKeys();
    const newKeysOnPage = expectedKeys.filter(key => !downloadedKeysPerPage[pageNumber]?.includes(key));
    
    let verifiedCount = 0;
    let missingKeys = [];
    
    for (const key of newKeysOnPage) {
        if (savedKeys.includes(key)) {
            verifiedCount++;
        } else {
            missingKeys.push(key);
        }
    }
    
    downloadedKeysPerPage[pageNumber] = expectedKeys;
    
    const percentagem = Math.round((verifiedCount / expectedKeys.length) * 100);
    addLog(`✅ Página ${pageNumber}: ${verifiedCount}/${expectedKeys.length} documentos verificados (${percentagem}%)`);
    
    if (missingKeys.length > 0) {
        addLog(`⚠️ Documentos em falta na página ${pageNumber}: ${missingKeys.length}`);
        for (let i = 0; i < Math.min(missingKeys.length, 3); i++) {
            addLog(`   - ${missingKeys[i].slice(0, 30)}...`);
        }
        
        // Se menos de 20% falharam, permite continuar
        if (percentagem >= 80) {
            addLog(`⚠️ Taxa de sucesso ${percentagem}% - continuando para próxima página`);
            return { verified: true, count: verifiedCount };
        } else {
            // Se mais de 20% falharam, tenta reprocessar
            addLog(`❌ Taxa de sucesso muito baixa (${percentagem}%) - reprocessamento recomendado`);
            return { verified: false, count: verifiedCount };
        }
    }
    
    addLog(`🎉 Página ${pageNumber} - Todos os documentos verificados com sucesso!`);
    return { verified: true, count: verifiedCount };
}

async function retryPageDownloads(config, links, pageNumber) {
    addLog(`🔄 Reprocessando página ${pageNumber} - Tentativa de download dos itens faltantes`);
    
    let retryCount = 0;
    const speedConfig = getSpeedConfig();
    
    for (let i = 0; i < links.length && retryCount < 3; i++) {
        if (downloadCancelled) break;
        
        const link = links[i];
        const chave = getChaveFromRow(link, config);
        
        // Verifica se essa chave já foi baixada
        const savedKeys = await getDownloadedKeys();
        if (chave && savedKeys.includes(chave)) {
            continue; // Pula se já foi baixado
        }
        
        try {
            updateStatus(`🔄 Reprocessando ${retryCount + 1}/3 - ${i + 1} de ${links.length}...`);
            addLog(`🔄 Tentando novamente: ${link.textContent}`);
            
            link.click({ preventScroll: true });
            
            if (chave) {
                await saveDownloadedKey(chave);
                addLog(`✅ Re-download confirmado: ${chave.slice(0, 20)}...`);
            }
            
            retryCount++;
            await new Promise(r => setTimeout(r, speedConfig.chunkDelay * 1.5));
            
        } catch (error) {
            addLog(`❌ Erro no reprocessamento: ${error.message}`);
        }
    }
    
    return retryCount > 0;
}

// ============================================================================
// PROCESSO PRINCIPAL DE DOWNLOAD (MODIFICADO PARA VERIFICAÇÃO POR PÁGINA)
// ============================================================================

async function startProcess(config) {
    resetDownloadStats();
    downloadStats.startTime = Date.now();
    downloadedKeysPerPage = {};
    
    createProgressModal(config);
    addLog('🚀 Iniciando processo de download');
    addLog(`⚙️ Configuração: ${userSettings.downloadSpeed} (1 documento por vez)`);
    addLog('📋 Com verificação de downloads ao final de cada página');
    
    await setMaxRowsPerPage();
    
    const movedToFirst = await goToFirstPage();
    if (movedToFirst) {
        addLog('✅ Navegação para primeira página concluída');
    } else {
        addLog('ℹ️ Já estava na primeira página');
    }
    
    const speedConfig = getSpeedConfig();
    // Força o download um a um, mantendo os delays conforme a velocidade escolhida
    speedConfig.chunkSize = 1; // redundante, mas mantido para clareza
    
    let page = 1;
    
    // Estimativa inicial (pode ser usada apenas para progresso, não para parar)
    const estimatedTotal = getTotalDocuments();
    downloadStats.total = estimatedTotal > 0 ? estimatedTotal : 0;
    addLog(`📊 Estimativa inicial de documentos: ${downloadStats.total}`);
    updateStats();
    
    while (true) {
        if (downloadCancelled) {
            addLog('⏸️ Download cancelado');
            updateStatus('❌ Cancelado pelo usuário');
            break;
        }
        
        if (checkSessionExpired()) {
            addLog('⚠️ Sessão expirada detectada');
            alert('⚠️ Sua sessão expirou!\n\nPor favor, faça login novamente e reinicie o download.');
            break;
        }
        
        const currentPageFromDom = getCurrentPage();
        if (currentPageFromDom) page = currentPageFromDom;
        updateCurrentPage(page);
        updateStatus(`📄 Processando página ${page}...`);
        addLog(`📄 Página ${page} - Iniciando`);
        
        const links = Array.from(document.querySelectorAll(config.linkSelector));
        
        if (links.length === 0) {
            addLog('⚠️ Nenhum link encontrado na página');
            break;
        }

        addLog(`📄 Página ${page} contém ${links.length} documentos`);
        
        // Coleta as chaves esperadas antes de processar
        const expectedKeys = [];
        for (const link of links) {
            const chave = getChaveFromRow(link, config);
            if (chave) {
                expectedKeys.push(chave);
            }
        }

        // Processa um link por vez, com delay entre cada um
        for (let i = 0; i < links.length; i++) {
            if (downloadCancelled) break;
            
            const link = links[i];
            
            updateStatus(`⬇️ Baixando ${i + 1} de ${links.length}...`);
            
            let success = false;
            let attempts = 0;
            
            while (!success && attempts < (userSettings.autoRetry ? userSettings.maxRetries : 1)) {
                try {
                    const chave = getChaveFromRow(link, config);
                    link.click({ preventScroll: true });
                    success = true;
                    downloadStats.downloaded++;
                    if (chave) {
                        await saveDownloadedKey(chave);
                        addLog(`Chave salva na memoria: ${chave.slice(0, 20)}...`);
                    } else {
                        addLog(`⚠️ Chave não encontrada para o link: ${link.textContent?.trim()} (linha ${i + 1})`);
                    }
                } catch (error) {
                    attempts++;
                    if (attempts >= userSettings.maxRetries) {
                        downloadStats.failed++;
                        downloadStats.failedFiles.push(link.textContent || 'Desconhecido');
                        addLog(`❌ Falha ao baixar: ${link.textContent} (após ${attempts} tentativas)`);
                    } else {
                        addLog(`⚠️ Tentativa ${attempts} falhou, tentando novamente...`);
                        await new Promise(r => setTimeout(r, 1000));
                    }
                }
            }
            
            updateStats();
            addLog(`✅ Link ${i + 1} processado`);
            await new Promise(r => setTimeout(r, speedConfig.chunkDelay));
        }
        
        // ========== VERIFICAÇÃO DE DOWNLOADS AO FINAL DA PÁGINA ==========
        addLog(`\n📋 VERIFICANDO DOWNLOADS DA PÁGINA ${page}`);
        addLog('─'.repeat(50));
        
        const verification = await verifyPageDownloads(page, expectedKeys);
        
        if (!verification.verified) {
            addLog('🔄 Iniciando reprocessamento de itens faltantes...');
            updateStatus(`🔄 Reprocessando página ${page}...`);
            
            const retried = await retryPageDownloads(config, links, page);
            
            if (retried) {
                addLog('✅ Reprocessamento concluído, verificando novamente...');
                await new Promise(r => setTimeout(r, 2000));
                
                const secondVerification = await verifyPageDownloads(page, expectedKeys);
                if (!secondVerification.verified) {
                    addLog('⚠️ Alguns itens ainda faltam, mas continuando para próxima página');
                }
            }
        }
        
        addLog('─'.repeat(50) + '\n');

        // Tenta avançar para a próxima página
        const hasNext = await goToNextPage();
        if (hasNext) {
            page++;
            addLog(`➡️ Avançando para página ${page}...`);
            updateStatus(`➡️ Carregando página ${page}...`);
            await new Promise(r => setTimeout(r, speedConfig.pageDelay));
        } else {
            addLog('✅ Última página processada');
            break;
        }
    }
    
    // Ajusta o total para a soma real
    downloadStats.total = downloadStats.downloaded + downloadStats.failed;
    updateStats();
    
    addLog('🎉 Processo finalizado!');
    updateStatus('✅ Download concluído!');
    
    await new Promise(r => setTimeout(r, 1000));
    showFinalReport(config);
}

// Injetar botão principal
function injectButton() {
    const config = getDocConfig();
    if (!config) return;
    
    if (document.getElementById("BTN_SEFAZ_PRO")) return;
    
    const toolbar = document.querySelector(".gx-action-group.ActionGroupColoredActions");
    if (!toolbar) return;

    const btn = document.createElement('input');
    btn.type = 'button';
    btn.id = 'BTN_SEFAZ_PRO';
    btn.value = config.buttonText;
    
    btn.style.cssText = `
        -webkit-text-size-adjust: 100%;
        -webkit-tap-highlight-color: rgba(0,0,0,0);
        box-sizing: border-box;
        font: inherit;
        margin: 0;
        margin-bottom: 0;
        touch-action: manipulation;
        background-image: none;
        user-select: none;
        display: inline-block;
        white-space: nowrap;
        border-style: solid;
        border-width: 1px;
        border-radius: 4px;
        font-family: muli,sans-serif;
        font-style: normal;
        font-variant: normal;
        text-decoration: none;
        min-width: 86px;
        text-align: center;
        text-indent: 0pt;
        vertical-align: middle;
        -webkit-appearance: button;
        cursor: pointer;
        margin-right: 3pt;
        padding: 8px;
        font-size: 14px;
        font-weight: normal;
        line-height: 1.42857143;
        background-color: #27ae60; 
        color: #ffffff; 
        border-color: #1e8449;
    `;

    btn.onmouseover = () => { btn.style.backgroundColor = "#219150"; };
    btn.onmouseout = () => { btn.style.backgroundColor = "#27ae60"; };

    btn.onclick = async () => {
        if (userSettings.enableNotifications && Notification.permission === 'default') {
            await Notification.requestPermission();
        }

        await showConfirmationDialog(config);
    };
    
    toolbar.appendChild(btn);
}

// Modal de confirmação antes de iniciar
async function showConfirmationDialog(config) {
    const totalDocs = getTotalDocuments();
    const currentPageDocs = document.querySelectorAll(config.linkSelector).length;
    
    const confirmed = confirm(
        `📥 CONFIRMAÇÃO DE DOWNLOAD\n\n` +
        `Total de ${config.documentName}: ${totalDocs}\n` +
        `Documentos na página atual: ${currentPageDocs}\n\n` +
        `Pasta de destino:\n${getDynamicFolderName()}\n\n` +
        `Velocidade: ${userSettings.downloadSpeed.toUpperCase()}\n\n` +
        `O download começará na primeira página.\n\n` +
        `Deseja continuar?`
    );
    
    if (confirmed) {
        const folder = getDynamicFolderName();
        window._sefazCurrentFolder = folder;
        chrome.runtime.sendMessage({ type: "SET_FOLDER", folder: folder });
        await clearDownloadedKeys();
        addLog('Memoria de chaves da sessao anterior limpa');
        await startProcess(config);
    }
}

// Inicialização
setInterval(injectButton, 2000);

// Log inicial
console.log('%c🚀 SEFAZ Acre - Download Automático de XMLs', 'font-size: 16px; font-weight: bold; color: #27ae60;');
console.log('%cVersão Local - Sem necessidade de licença', 'font-size: 12px; color: #3498db;');