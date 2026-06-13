let folderName = "";

// Escuta a mensagem do content.js com o nome da pasta formatado
chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "SET_FOLDER") {
        folderName = msg.folder;
        console.log("Pasta definida para: " + folderName);
    }
});

// Intercepta o processo de download para sugerir o novo caminho (pasta)
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
    if (folderName !== "") {
        // Garante que o nome da pasta seja seguro para o sistema de arquivos
        const safeFolder = folderName.replace(/[\\/:*?"<>|]/g, '');
        
        suggest({
            filename: safeFolder + "/" + item.filename,
            conflictAction: "overwrite"
        });
    }
});