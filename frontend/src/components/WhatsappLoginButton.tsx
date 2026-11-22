import React, { useEffect, useRef } from 'react';

declare global {
  interface Window {
    FB: any;
  }
}

interface WhatsAppLoginButtonProps {
  empresaId: number | string;
}

export function WhatsAppLoginButton({ empresaId }: WhatsAppLoginButtonProps) {
  const signupDataRef = useRef<{ wabaId?: string; phoneNumberId?: string }>({});

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.origin.endsWith('facebook.com')) return;

      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;

        if (data?.type === 'WA_EMBEDDED_SIGNUP' && data?.data) {
          console.log('[WA Embedded Signup] Dados recebidos:', data.data);

          if (data.data.waba_id) {
            signupDataRef.current.wabaId = String(data.data.waba_id);
          }
          if (data.data.phone_number_id) {
            signupDataRef.current.phoneNumberId = String(data.data.phone_number_id);
          }
        }
      } catch {
        // Ignora mensagens que não sejam JSON do Embedded Signup
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const lidarComConexao = () => {
    if (!window.FB) {
      alert('O SDK do Facebook ainda não foi carregado pelo navegador. Recarrega a página e tenta novamente.');
      return;
    }

    // Limpa dados anteriores antes de iniciar nova tentativa
    signupDataRef.current = {};

    window.FB.login(
      function (response: any) {
        console.log('Resposta completa do FB.login:', response);

        if (response.authResponse) {
          const code = response.authResponse.code;

          fetch('https://neweris-food-opl5.vercel.app/whatsapp/conectar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              code,
              empresaId,
              wabaId: signupDataRef.current.wabaId,
              phoneNumberId: signupDataRef.current.phoneNumberId,
            }),
          })
            .then((res) => res.json())
            .then((data) => {
              if (data.sucesso) {
                alert('WhatsApp conectado com sucesso!');
              } else {
                alert('Erro ao conectar: ' + data.erro);
              }
            })
            .catch((err) => console.error('Erro na requisição:', err));
        } else {
          console.log('Utilizador cancelou o login.');
        }
      },
      {
        config_id: '1024949793966061',
        response_type: 'code',
        override_default_response_type: true,
        extras: {
          setup: {},
          featureType: 'whatsapp_business_app_onboarding',
          sessionInfoVersion: '3',
        },
      }
    );
  };

  return (
    <button
      onClick={lidarComConexao}
      style={{
        backgroundColor: '#25D366',
        color: '#fff',
        padding: '10px 20px',
        borderRadius: '8px',
        border: 'none',
        cursor: 'pointer',
        fontWeight: 'bold',
      }}
    >
      Conectar WhatsApp Business
    </button>
  );
}