import { Router } from 'express';
import axios from 'axios';
import { PrismaClient } from '@prisma/client';

export const whatsappRoutes = Router();
const prisma = new PrismaClient();

// Função auxiliar para enviar mensagens usando as credenciais da empresa específica
async function enviarMensagemWhatsApp(phoneNumberId: string, accessToken: string, para: string, texto: string) {
    try {
        const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;

        const payload = {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: para,
            type: 'text',
            text: { body: texto }
        };

        const headers = {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
        };

        await axios.post(url, payload, { headers });
        console.log(`Mensagem enviada com sucesso para ${para}`);
    } catch (error: any) {
        if (axios.isAxiosError(error) && error.response) {
            console.error('Erro na resposta da Meta:', JSON.stringify(error.response.data, null, 2));
        } else {
            console.error('Erro ao enviar mensagem pelo WhatsApp:', error);
        }
    }
}

// 0. Endpoint para receber o código do Embedded Signup e conectar a empresa
whatsappRoutes.post('/conectar', async (req, res) => {
    const { code, empresaId } = req.body;
    let { wabaId, phoneNumberId } = req.body;

    console.log('[WhatsApp Conectar] Recebido request para empresaId:', empresaId);
    console.log('[WhatsApp Conectar] Código de autorização (code):', code ? 'Presente' : 'Ausente');
    console.log('[WhatsApp Conectar] Dados recebidos do evento:', { wabaId, phoneNumberId });

    if (!code || !empresaId) {
        return res.status(400).json({ 
            sucesso: false, 
            erro: 'Código de autorização (code) e ID da empresa são obrigatórios.' 
        });
    }

    try {
        const appId = process.env.META_APP_ID || '1844166906998944';
        const appSecret = process.env.META_APP_SECRET;

        if (!appSecret) {
            return res.status(500).json({ 
                sucesso: false, 
                erro: 'META_APP_SECRET não configurado no servidor.' 
            });
        }

        // 1. Troca o código temporário por um Access Token na Meta
        const tokenResponse = await axios.post(`https://graph.facebook.com/v20.0/oauth/access_token`, null, {
            params: {
                client_id: appId,
                client_secret: appSecret,
                code: code
            }
        });

        console.log('[WhatsApp Conectar] Token obtido com sucesso!');
        const accessToken = tokenResponse.data.access_token;

        if (!accessToken) {
            return res.status(400).json({ sucesso: false, erro: 'Não foi possível obter o token de acesso da Meta.' });
        }

        // 2. Fallback: se wabaId não veio pelo postMessage do frontend, extrai via debug_token (granular_scopes)
        if (!wabaId) {
            const debugResponse = await axios.get(`https://graph.facebook.com/v20.0/debug_token`, {
                params: {
                    input_token: accessToken,
                    access_token: `${appId}|${appSecret}`
                }
            });

            const granularScopes = debugResponse.data?.data?.granular_scopes || [];
            const wabaScope = granularScopes.find(
                (s: any) => s.scope === 'whatsapp_business_management' || s.scope === 'whatsapp_business_messaging'
            );
            wabaId = wabaScope?.target_ids?.[0];
        }

        console.log('[WhatsApp Conectar] WABA ID final:', wabaId);

        if (!wabaId) {
            return res.status(400).json({ 
                sucesso: false, 
                erro: 'Nenhuma conta WABA encontrada na autorização.' 
            });
        }

        // 3. Se o phoneNumberId não veio no evento, busca na WABA
        if (!phoneNumberId) {
            const phonesResponse = await axios.get(`https://graph.facebook.com/v20.0/${wabaId}/phone_numbers`, {
                headers: { Authorization: `Bearer ${accessToken}` }
            });
            phoneNumberId = phonesResponse.data?.data?.[0]?.id;
        }

        console.log('[WhatsApp Conectar] Phone Number ID final:', phoneNumberId);

        if (!phoneNumberId) {
            return res.status(400).json({ 
                sucesso: false, 
                erro: 'Nenhum número de telefone do WhatsApp encontrado nesta WABA.' 
            });
        }

        // 3.5 Inscreve o app na WABA para que a Meta envie eventos/mensagens para o /webhook
        await axios.post(
            `https://graph.facebook.com/v20.0/${wabaId}/subscribed_apps`,
            {},
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        console.log('[WhatsApp Conectar] Webhook subscrito na WABA com sucesso!');

        // 4. Salva ou atualiza na base de dados Neon via Prisma
        const registro = await prisma.businessWhatsapp.upsert({
            where: { empresaId: Number(empresaId) },
            update: {
                accessToken: accessToken,
                wabaId: String(wabaId),
                phoneNumberId: String(phoneNumberId),
                status: 'CONECTADO',
                updatedAt: new Date(),
            },
            create: {
                empresaId: Number(empresaId),
                accessToken: accessToken,
                wabaId: String(wabaId),
                phoneNumberId: String(phoneNumberId),
                status: 'CONECTADO',
            },
        });

        console.log('[WhatsApp Conectar] Gravado na base de dados Neon com sucesso!');

        return res.status(200).json({
            sucesso: true,
            mensagem: 'WhatsApp conectado e guardado com sucesso!',
            dados: registro
        });

    } catch (error: any) {
        if (axios.isAxiosError(error) && error.response) {
            console.error('--- ERRO DETALHADO DA META API ---');
            console.error(JSON.stringify(error.response.data, null, 2));
            console.error('-----------------------------------');
            return res.status(400).json({ 
                sucesso: false, 
                erro: error.response.data.error?.message || 'Erro na API da Meta.',
                detalhesMeta: error.response.data.error 
            });
        }
        console.error('Erro interno inesperado:', error);
        return res.status(500).json({ sucesso: false, erro: 'Erro interno no servidor ao conectar o WhatsApp.' });
    }
});

// 1. Verificação do Webhook (GET)
whatsappRoutes.get('/webhook', (req, res) => {
    const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || 'minha_senha_secreta_123';

    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode && token) {
        if (mode === 'subscribe' && token === VERIFY_TOKEN) {
            console.log('Webhook do WhatsApp verificado com sucesso!');
            return res.status(200).send(challenge);
        } else {
            return res.sendStatus(403);
        }
    }
    return res.sendStatus(400);
});

// 2. Recebimento de Mensagens Multi-Tenant (POST)
whatsappRoutes.post('/webhook', async (req, res) => {
    try {
        const body = req.body;

        if (body.object === 'whatsapp_business_account') {
            for (const entry of body.entry) {
                for (const change of entry.changes) {
                    const value = change.value;
                    const metadata = value.metadata;

                    if (metadata && metadata.phone_number_id) {
                        const targetPhoneNumberId = metadata.phone_number_id;

                        const configWhatsapp = await prisma.businessWhatsapp.findUnique({
                            where: { phoneNumberId: targetPhoneNumberId }
                        });

                        if (!configWhatsapp) {
                            console.warn(`Nenhuma empresa encontrada para o Phone Number ID: ${targetPhoneNumberId}`);
                            continue;
                        }

                        if (value && value.messages && value.messages.length > 0) {
                            const mensagemRecebida = value.messages[0];
                            const telefoneRemetente = mensagemRecebida.from;
                            const textoMensagem = mensagemRecebida.text?.body || '';

                            console.log(`[Empresa ID: ${configWhatsapp.empresaId}] Mensagem de ${telefoneRemetente}: "${textoMensagem}"`);

                            await enviarMensagemWhatsApp(
                                configWhatsapp.phoneNumberId,
                                configWhatsapp.accessToken,
                                telefoneRemetente,
                                `Olá! Bem-vindo à NewerisFood 🍕. Recebemos a tua mensagem: "${textoMensagem}".`
                            );
                        }
                    }
                }
            }
            return res.status(200).send('EVENT_RECEIVED');
        }

        return res.sendStatus(404);
    } catch (error) {
        console.error('Erro ao processar webhook multi-tenant do WhatsApp:', error);
        return res.status(500).json({ erro: 'Erro interno no webhook.' });
    }
});