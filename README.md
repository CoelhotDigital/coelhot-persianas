# Coelhot Persianas — Site/App de Vendas

Site + app instalável (PWA) com catálogo, orçamento em 3 passos, animações Lottie e painel de vendas.
Feito em **Node.js puro, sem dependências** — não precisa de `npm install`.

## O que tem

| Recurso | Onde |
|---|---|
| Home no visual do layout (preto + dourado) | `/` |
| Catálogo com filtro por ambiente e detalhes do produto | `/#catalogo` |
| Orçamento em 3 passos (modelo → medidas → contato), várias janelas por pedido | `/#orcamento` |
| Cada pedido é **salvo no painel** e abre o **WhatsApp já com a mensagem pronta** | — |
| Botão flutuante do WhatsApp com animação, barra de atalhos no celular | — |
| Animações Lottie (persiana, sol, fita métrica, pulso, sucesso) | `public/lottie/` |
| App instalável no celular (PWA) + funciona com internet fraca | `manifest.webmanifest`, `sw.js` |
| **Painel de vendas**: pedidos, status (novo → em contato → visita → vendido), anotações, valor vendido, funil (visitas, cliques no WhatsApp, orçamentos), exportar CSV | `/admin` |
| Editar produtos, textos e preço/m² pelo painel | `/admin` → Produtos |
| Depoimentos (a seção só aparece quando você cadastra) | `/admin` → Depoimentos |
| Origem do cliente (UTM: Instagram, Google, anúncio...) | salvo em cada pedido |
| Aviso automático de novo pedido via webhook (n8n, Make, Zapier, Discord) | `NOTIFY_WEBHOOK` |

## 1. Configurar

```bash
cp .env.example .env
nano .env
```
Troque **WHATSAPP_NUMBER** (ex.: `5511987654321`) e **ADMIN_PASSWORD**.
Para mostrar estimativa de preço no orçamento: ajuste os preços por m² (no painel ou em `data/produtos.json`) e coloque `SHOW_PRICES=true`.

## 2. Instalar na VPS (Ubuntu/Debian)

### Opção A — Docker (recomendado)
```bash
# na VPS
sudo apt update && sudo apt install -y docker.io docker-compose-v2 nginx certbot python3-certbot-nginx
# envie a pasta (do seu PC):  scp -r coelhot root@IP_DA_VPS:/var/www/
cd /var/www/coelhot
cp .env.example .env && nano .env
sudo docker compose up -d --build
```

### Opção B — Node direto (sem Docker)
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs nginx certbot python3-certbot-nginx
cd /var/www/coelhot && cp .env.example .env && nano .env
sudo chown -R www-data:www-data /var/www/coelhot/data
sudo cp deploy/coelhot.service /etc/systemd/system/
sudo systemctl enable --now coelhot
```

### Domínio + HTTPS (as duas opções)
Aponte o DNS do domínio (registro A) para o IP da VPS. Depois:
```bash
sudo cp deploy/nginx-coelhot.conf /etc/nginx/sites-available/coelhot
sudo nano /etc/nginx/sites-available/coelhot        # troque seudominio.com.br
sudo ln -s /etc/nginx/sites-available/coelhot /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d seudominio.com.br -d www.seudominio.com.br
```
> HTTPS é obrigatório para o app poder ser instalado no celular.

Opcional (recomendado): baixe a biblioteca Lottie para dentro do projeto, assim as animações não dependem de CDN:
```bash
curl -o public/vendor/lottie_light.min.js https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie_light.min.js
```

Testar localmente: `node server.js` → http://localhost:3000

## 3. Usar no dia a dia
- Painel: `https://seudominio.com.br/admin`
- Clique no telefone do cliente para abrir o WhatsApp dele já com uma saudação.
- Mude o status conforme avança. Ao fechar, coloque o **valor da venda** — o painel soma o faturado.
- Links com origem para medir o que vende mais:
  - Bio do Instagram: `https://seudominio.com.br/?utm_source=instagram`
  - Anúncio: `https://seudominio.com.br/?utm_source=facebook&utm_campaign=blackout-dezembro`

## Arquivos e backup
- `data/leads.json` — pedidos · `data/produtos.json` — catálogo · `data/stats.json` — visitas/cliques · `data/depoimentos.json`
- Backup: copie a pasta `data/` (ex.: `crontab` com `tar czf ~/backup-$(date +%F).tgz /var/www/coelhot/data`).

## Personalizar
- **Fotos**: as imagens em `public/img/` foram recortadas do layout do designer e são provisórias. Troque por fotos reais das suas instalações (mesmo nome de arquivo, ~1200px de largura).
- **Logo**: `public/img/logo.jpg` (de preferência um PNG/SVG em alta do designer) e ícones do app em `public/icons/`.
- **Lottie**: os arquivos em `public/lottie/` são JSON padrão — dá para substituir por animações do LottieFiles com o mesmo nome.
- Textos da página: `public/index.html`. Cores: topo de `public/css/style.css`.
- Ao alterar arquivos do site, mude `VERSION` em `public/sw.js` (ex.: `coelhot-v2`) para o app dos clientes atualizar.
