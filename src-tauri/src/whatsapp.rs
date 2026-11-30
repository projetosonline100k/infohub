//! Guia "Conversas" do Jarvis: envia a mensagem que o Davi escreveu pelo WAHA
//! (WhatsApp rodando no Mac, ver scripts/instalar-whatsapp.sh). Só envia
//! quando ele clica em Enviar — nada aqui manda mensagem sozinho. A mensagem
//! enviada volta pelo webhook (receptor) e aparece na conversa como as outras.

use std::io::Write;
use std::process::{Command, Stdio};

/// `conta`: qual número (20/10/2026, Davi conectou o pessoal). "principal" (ou nada) = o de sempre,
/// em ~/.infopro-hub/whatsapp; os outros ficam em ~/.infopro-hub/whatsapp-<conta>, cada um com o seu WAHA.
fn config(conta: Option<&str>) -> Result<serde_json::Value, String> {
    let pasta = match conta.map(|c| c.chars().filter(|x| x.is_ascii_alphanumeric()).collect::<String>()) {
        Some(c) if !c.is_empty() && c != "principal" => format!(".infopro-hub/whatsapp-{c}/config.json"),
        _ => ".infopro-hub/whatsapp/config.json".to_string(),
    };
    let caminho = std::env::var_os("HOME")
        .map(|h| std::path::PathBuf::from(h).join(pasta))
        .ok_or("HOME não encontrado")?;
    let texto = std::fs::read_to_string(caminho).map_err(|_| "O WhatsApp não está configurado neste Mac.".to_string())?;
    serde_json::from_str(&texto).map_err(|e| e.to_string())
}

// Registro de cada envio (sem o texto da mensagem): pra entender falhas.
fn registrar(linha: &str) {
    if let Some(h) = std::env::var_os("HOME") {
        let caminho = std::path::PathBuf::from(h).join(".infopro-hub/whatsapp/envio.log");
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(caminho) {
            let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
            let _ = writeln!(f, "{agora} {linha}");
        }
    }
}

#[tauri::command]
pub async fn whatsapp_enviar(chat_id: String, texto: String, conta: Option<String>, responder_a: Option<String>, mencoes: Option<Vec<String>>) -> Result<serde_json::Value, String> {
    registrar(&format!("pedido chat={chat_id} tamanho={} conta={}", texto.len(), conta.as_deref().unwrap_or("principal")));
    let resultado = enviar(chat_id, texto, conta, responder_a, mencoes).await;
    registrar(&match &resultado { Ok(_) => "ok".to_string(), Err(e) => format!("erro: {e}") });
    resultado
}

async fn enviar(chat_id: String, texto: String, conta: Option<String>, responder_a: Option<String>, mencoes: Option<Vec<String>>) -> Result<serde_json::Value, String> {
    let texto = texto.trim().to_string();
    if texto.is_empty() || chat_id.trim().is_empty() {
        return Err("Mensagem vazia".into());
    }
    let cfg = config(conta.as_deref())?;
    let mut corpo = serde_json::json!({
        "session": cfg["sessao"].as_str().unwrap_or("default"),
        "chatId": chat_id,
        "text": texto,
    });
    // Responder uma mensagem específica (26/10): a resposta sai citando ela, como no WhatsApp.
    if let Some(id) = responder_a.filter(|i| !i.trim().is_empty()) { corpo["reply_to"] = id.into(); }
    // @ no grupo (26/10): o texto leva "@<número>" e a lista diz quem foi marcado.
    if let Some(m) = mencoes.filter(|m| !m.is_empty()) { corpo["mentions"] = m.into(); }
    post_waha(&cfg, "/api/sendText", corpo).await
}

/// Opções da mensagem (26/10, Davi: "o que mais tiver no WhatsApp normal"): reagir, encaminhar, apagar
/// para todos e editar. Só rodam quando ele escolhe no menu da mensagem.
/// Participantes do grupo, para o @ (26/10): id (às vezes @lid) e o número (pn).
#[tauri::command]
pub async fn whatsapp_participantes(chat_id: String, conta: Option<String>) -> Result<serde_json::Value, String> {
    let cfg = config(conta.as_deref())?;
    let cod = |s: &str| s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect::<String>();
    let caminho = format!("/api/{}/groups/{}/participants/v2", cod(cfg["sessao"].as_str().unwrap_or("default")), cod(&chat_id));
    pedir_waha(&cfg, "GET", &caminho, serde_json::json!({})).await
}

#[tauri::command]
pub async fn whatsapp_reagir(message_id: String, reacao: String, conta: Option<String>) -> Result<serde_json::Value, String> {
    let cfg = config(conta.as_deref())?;
    let corpo = serde_json::json!({ "session": cfg["sessao"].as_str().unwrap_or("default"), "messageId": message_id, "reaction": reacao });
    pedir_waha(&cfg, "PUT", "/api/reaction", corpo).await
}

#[tauri::command]
pub async fn whatsapp_encaminhar(chat_id: String, message_id: String, conta: Option<String>) -> Result<serde_json::Value, String> {
    let cfg = config(conta.as_deref())?;
    let corpo = serde_json::json!({ "session": cfg["sessao"].as_str().unwrap_or("default"), "chatId": chat_id, "messageId": message_id });
    registrar(&format!("encaminhar para chat={chat_id}"));
    post_waha(&cfg, "/api/forwardMessage", corpo).await
}

fn caminho_mensagem(cfg: &serde_json::Value, chat_id: &str, message_id: &str) -> String {
    let cod = |s: &str| s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect::<String>();
    format!("/api/{}/chats/{}/messages/{}", cod(cfg["sessao"].as_str().unwrap_or("default")), cod(chat_id), cod(message_id))
}

#[tauri::command]
pub async fn whatsapp_apagar(chat_id: String, message_id: String, conta: Option<String>) -> Result<serde_json::Value, String> {
    let cfg = config(conta.as_deref())?;
    registrar(&format!("apagar para todos chat={chat_id}"));
    pedir_waha(&cfg, "DELETE", &caminho_mensagem(&cfg, &chat_id, &message_id), serde_json::json!({})).await
}

#[tauri::command]
pub async fn whatsapp_editar(chat_id: String, message_id: String, texto: String, conta: Option<String>) -> Result<serde_json::Value, String> {
    let cfg = config(conta.as_deref())?;
    if texto.trim().is_empty() { return Err("Texto vazio".into()); }
    pedir_waha(&cfg, "PUT", &caminho_mensagem(&cfg, &chat_id, &message_id), serde_json::json!({ "text": texto.trim() })).await
}

/// Áudio gravado no Jarvis (microfone): vai como mensagem de voz. O WAHA
/// converte pro formato do WhatsApp (convert: true).
#[tauri::command]
pub async fn whatsapp_enviar_audio(chat_id: String, base64: String, mimetype: String, conta: Option<String>) -> Result<serde_json::Value, String> {
    registrar(&format!("pedido de audio chat={chat_id} tamanho={}", base64.len()));
    if base64.is_empty() || chat_id.trim().is_empty() {
        return Err("Áudio vazio".into());
    }
    let cfg = config(conta.as_deref())?;
    let corpo = serde_json::json!({
        "session": cfg["sessao"].as_str().unwrap_or("default"),
        "chatId": chat_id,
        "file": { "mimetype": mimetype, "data": base64, "filename": "audio" },
        "convert": true,
    });
    let resultado = post_waha(&cfg, "/api/sendVoice", corpo).await;
    registrar(&match &resultado { Ok(_) => "audio ok".to_string(), Err(e) => format!("audio erro: {e}") });
    resultado
}

/// Estado da conexão do WhatsApp (12/11, Davi: "coloque o QR code no sistema para eu escanear direto"). Se a sessão caiu
/// (FAILED/STOPPED), religa; quando pede o QR (SCAN_QR_CODE), a tela busca a imagem em `whatsapp_qr`.
#[tauri::command]
pub async fn whatsapp_conexao(conta: Option<String>) -> Result<serde_json::Value, String> {
    let cfg = config(conta.as_deref())?;
    let sessao = cfg["sessao"].as_str().unwrap_or("default").to_string();
    let caminho = format!("/api/sessions/{sessao}");
    let mut estado = pedir_waha(&cfg, "GET", &caminho, serde_json::json!({})).await?;
    let status = estado["status"].as_str().unwrap_or("").to_string();
    if status == "FAILED" || status == "STOPPED" {
        registrar(&format!("religar sessao {sessao} (estava {status})"));
        let acao = if status == "STOPPED" { "start" } else { "restart" };
        let _ = pedir_waha(&cfg, "POST", &format!("{caminho}/{acao}"), serde_json::json!({})).await;
        estado = pedir_waha(&cfg, "GET", &caminho, serde_json::json!({})).await?;
    }
    Ok(serde_json::json!({
        "status": estado["status"],
        "nome": estado["me"]["pushName"],
        "numero": estado["me"]["id"],
    }))
}

/// Imagem do QR code (base64) para conectar o número: WhatsApp > Aparelhos conectados > Conectar.
#[tauri::command]
pub async fn whatsapp_qr(conta: Option<String>) -> Result<serde_json::Value, String> {
    let cfg = config(conta.as_deref())?;
    let sessao = cfg["sessao"].as_str().unwrap_or("default").to_string();
    pedir_waha(&cfg, "GET", &format!("/api/{sessao}/auth/qr"), serde_json::json!({})).await
}

/// Perfil do número (30/11, "Configurações do número"): nome e foto atuais.
#[tauri::command]
pub async fn whatsapp_perfil(conta: Option<String>) -> Result<serde_json::Value, String> {
    let cfg = config(conta.as_deref())?;
    let sessao = cfg["sessao"].as_str().unwrap_or("default").to_string();
    pedir_waha(&cfg, "GET", &format!("/api/{sessao}/profile"), serde_json::json!({})).await
}

/// Troca nome, recado ou foto (JPEG em base64). Só roda quando o Davi confirma na tela.
#[tauri::command]
pub async fn whatsapp_perfil_mudar(campo: String, valor: String, conta: Option<String>) -> Result<serde_json::Value, String> {
    let valor = valor.trim().to_string();
    if valor.is_empty() { return Err("Nada para trocar".into()); }
    let (rota, corpo) = match campo.as_str() {
        "nome" => ("name", serde_json::json!({ "name": valor })),
        "recado" => ("status", serde_json::json!({ "status": valor })),
        "foto" => ("picture", serde_json::json!({ "file": { "mimetype": "image/jpeg", "data": valor, "filename": "perfil.jpg" } })),
        _ => return Err("Campo desconhecido".into()),
    };
    let cfg = config(conta.as_deref())?;
    let sessao = cfg["sessao"].as_str().unwrap_or("default").to_string();
    registrar(&format!("perfil: trocar {campo} conta={}", conta.as_deref().unwrap_or("principal")));
    pedir_waha(&cfg, "PUT", &format!("/api/{sessao}/profile/{rota}"), corpo).await
}

/// Foto, vídeo ou arquivo arrastado/colado na conversa (26/10, Davi: "arrastar imagens no WhatsApp para
/// enviar"). Foto → sendImage, vídeo → sendVideo, o resto → sendFile; a legenda vai junto.
#[tauri::command]
pub async fn whatsapp_enviar_arquivo(chat_id: String, base64: String, mimetype: String, nome: String, legenda: Option<String>, conta: Option<String>) -> Result<serde_json::Value, String> {
    registrar(&format!("pedido de arquivo chat={chat_id} tipo={mimetype} tamanho={}", base64.len()));
    if base64.is_empty() || chat_id.trim().is_empty() {
        return Err("Arquivo vazio".into());
    }
    let cfg = config(conta.as_deref())?;
    let (rota, convert) = if mimetype.starts_with("image/") && mimetype != "image/gif" && mimetype != "image/svg+xml" {
        ("/api/sendImage", false)
    } else if mimetype.starts_with("video/") {
        ("/api/sendVideo", true)
    } else {
        ("/api/sendFile", false)
    };
    let mut corpo = serde_json::json!({
        "session": cfg["sessao"].as_str().unwrap_or("default"),
        "chatId": chat_id,
        "file": { "mimetype": mimetype, "data": base64, "filename": nome },
    });
    if let Some(l) = legenda.as_deref().map(str::trim).filter(|l| !l.is_empty()) { corpo["caption"] = l.into(); }
    if convert { corpo["convert"] = true.into(); }
    let resultado = post_waha(&cfg, rota, corpo).await;
    registrar(&match &resultado { Ok(_) => format!("arquivo ok {rota}"), Err(e) => format!("arquivo erro: {e}") });
    resultado
}

/// Endereço das fotos/vídeos/áudios guardados no Mac (servidos pelo
/// receptor): o Jarvis monta `<base><arquivo>?k=<chave>`.
#[tauri::command]
pub fn whatsapp_midia_base(conta: Option<String>) -> Result<serde_json::Value, String> {
    let cfg = config(conta.as_deref())?;
    let porta = cfg["porta"].as_u64().unwrap_or(3101);
    Ok(serde_json::json!({
        "base": format!("http://localhost:{porta}/midia/"),
        "chave": cfg["segredo_webhook"].as_str().unwrap_or(""),
    }))
}

/// POST no WAHA via curl (vem no macOS; o app não tem cliente HTTP próprio).
/// O corpo vai por arquivo temporário (áudio em base64 é grande) e a chave
/// por config do curl na entrada — nenhum dos dois na linha de comando.
async fn post_waha(cfg: &serde_json::Value, caminho: &str, corpo: serde_json::Value) -> Result<serde_json::Value, String> {
    pedir_waha(cfg, "POST", caminho, corpo).await
}

async fn pedir_waha(cfg: &serde_json::Value, metodo: &str, caminho: &str, corpo: serde_json::Value) -> Result<serde_json::Value, String> {
    let metodo = metodo.to_string();
    let url = format!("{}{}", cfg["waha_url"].as_str().unwrap_or("http://localhost:3000"), caminho);
    let chave = cfg["waha_api_key"].as_str().ok_or("Chave do WAHA ausente")?.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        let arquivo = std::env::temp_dir().join(format!("jarvis-wa-{}.json", std::process::id() as u128 * 1000 + std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.subsec_nanos() as u128).unwrap_or(0)));
        std::fs::write(&arquivo, corpo.to_string()).map_err(|e| e.to_string())?;
        let saida = (|| {
            let dados = format!("@{}", arquivo.display());
            let mut args: Vec<&str> = vec!["-sS", "--max-time", "180", "-X", &metodo, &url, "-K", "-", "-H", "Accept: application/json", "-w", "\n%{http_code}"];
            // GET (participantes) vai sem corpo.
            if metodo != "GET" { args.extend(["-H", "Content-Type: application/json", "--data-binary", &dados]); }
            let mut filho = Command::new("/usr/bin/curl")
                .args(&args)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
                .map_err(|e| format!("Não consegui chamar o WhatsApp: {e}"))?;
            {
                let entrada = filho.stdin.as_mut().ok_or("sem stdin")?;
                write!(entrada, "header = \"X-Api-Key: {chave}\"\n").map_err(|e| e.to_string())?;
            }
            filho.wait_with_output().map_err(|e| e.to_string())
        })();
        let _ = std::fs::remove_file(&arquivo);
        let saida = saida?;
        let texto = String::from_utf8_lossy(&saida.stdout).to_string();
        let (resposta, codigo) = texto.rsplit_once('\n').unwrap_or(("", texto.as_str()));
        if !saida.status.success() {
            return Err("O WhatsApp do Mac não respondeu (o WAHA está ligado?).".into());
        }
        if !codigo.trim().starts_with('2') {
            return Err(format!("O WhatsApp recusou o envio ({}): {}", codigo.trim(), resposta.chars().take(160).collect::<String>()));
        }
        Ok(serde_json::from_str(resposta).unwrap_or(serde_json::Value::Null))
    })
    .await
    .map_err(|e| e.to_string())?
}
