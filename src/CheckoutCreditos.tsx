import { useState } from 'react';
import { initMercadoPago, Payment } from '@mercadopago/sdk-react';
import { supabase } from './supabase';

type Pacote = {
  creditos: number;
  preco: string;
  destaque?: boolean;
};

type Props = {
  pacote: Pacote;
  onClose: () => void;
};

const publicKey = import.meta.env.VITE_MERCADOPAGO_PUBLIC_KEY;

if (publicKey) {
  initMercadoPago(publicKey);
}

export default function CheckoutCreditos({ pacote, onClose }: Props) {
  const [carregando, setCarregando] = useState(false);
  const [mensagem, setMensagem] = useState('');
  const [pix, setPix] = useState<{ qr_code?: string; qr_code_base64?: string; ticket_url?: string } | null>(null);
  const [status, setStatus] = useState('');

  const valor = Number(
    pacote.preco.replace('R$', '').replace('.', '').replace(',', '.').trim()
  );

  async function enviarPagamento(paymentData: any) {
    if (carregando) return;

    setCarregando(true);
    setMensagem('');

    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      const token = sessionData.session?.access_token;

      if (sessionError || !token) {
        throw new Error('Faça login novamente para comprar créditos.');
      }

      const response = await fetch('/api/criar-pagamento-direto', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          pacote: `credito${pacote.creditos}`,
          formData: paymentData.formData || paymentData,
        }),
      });

      const resultado = await response.json();

      if (!response.ok) {
        throw new Error(resultado.erro || 'Não foi possível iniciar o pagamento.');
      }

      const dadosPix = resultado.point_of_interaction?.transaction_data;

      if (dadosPix?.qr_code || dadosPix?.qr_code_base64) {
        setPix(dadosPix);
        setStatus('Aguardando pagamento do PIX.');
      } else if (resultado.status === 'approved') {
        setStatus('Pagamento aprovado! Seus créditos serão liberados automaticamente.');
      } else {
        setStatus('Pagamento enviado. A aprovação será confirmada automaticamente.');
      }

      return resultado;
    } catch (erro: any) {
      setMensagem(erro.message || 'Erro ao processar pagamento.');
      throw erro;
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 99999,
      background: 'rgba(0,0,0,0.82)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 16,
      overflowY: 'auto'
    }}>
      <div style={{
        width: '100%',
        maxWidth: 540,
        maxHeight: '92vh',
        overflowY: 'auto',
        background: '#171827',
        color: '#fff',
        border: '1px solid rgba(255,255,255,0.14)',
        borderRadius: 18,
        padding: 22
      }}>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12
        }}>
          <h2 style={{ margin: 0, fontSize: 21 }}>Finalizar compra</h2>
          <button onClick={onClose} style={{
            background: 'transparent',
            border: 0,
            color: '#fff',
            fontSize: 26,
            cursor: 'pointer'
          }}>×</button>
        </div>

        <div style={{
          background: 'rgba(139,92,246,0.14)',
          border: '1px solid rgba(139,92,246,0.4)',
          borderRadius: 12,
          padding: 14,
          marginBottom: 18
        }}>
          <div>{pacote.creditos} créditos</div>
          <strong style={{ fontSize: 25 }}>{pacote.preco}</strong>
        </div>

        {!publicKey && (
          <p style={{ color: '#ff8585' }}>
            Chave pública do Mercado Pago não configurada.
          </p>
        )}

        {publicKey && !status && (
          <>
            <p style={{ color: '#c9c9d5', fontSize: 14 }}>
              Escolha PIX ou cartão para concluir seu pagamento.
            </p>

            <Payment
              initialization={{ amount: valor }}
              customization={{
                visual: {
                  style: {
                    theme: 'dark',
                    customVariables: {
                      textPrimaryColor: '#ffffff',
                      textSecondaryColor: '#d1d5db',
                      inputBackgroundColor: '#171827',
                      formBackgroundColor: '#171827',
                      baseColor: '#8b5cf6',
                      outlinePrimaryColor: '#8b5cf6',
                      outlineSecondaryColor: '#6b7280',
                      inputFocusedBoxShadow: '0 0 0 2px rgba(139,92,246,0.25)'
                    }
                  }
                },
                paymentMethods: {
                  bankTransfer: 'all',
                  creditCard: 'all',
                  debitCard: 'all',
                  prepaidCard: 'all'
                }
              }}
              onSubmit={enviarPagamento}
              onError={() => setMensagem('Não foi possível carregar ou processar o formulário de pagamento. Tente novamente.')}
            />
          </>
        )}

        {carregando && (
          <p style={{ color: '#c4a5fd' }}>Processando pagamento...</p>
        )}

        {mensagem && (
          <p style={{ color: '#ff8585', fontSize: 14 }}>{mensagem}</p>
        )}

        {status && (
          <div style={{
            marginTop: 18,
            padding: 14,
            borderRadius: 12,
            background: 'rgba(34,197,94,0.10)',
            border: '1px solid rgba(34,197,94,0.35)'
          }}>
            <strong>{status}</strong>

            {pix?.qr_code_base64 && (
              <div style={{ textAlign: 'center', marginTop: 14 }}>
                <img
                  src={`data:image/png;base64,${pix.qr_code_base64}`}
                  alt="QR Code PIX"
                  style={{ width: 210, maxWidth: '100%', background: '#fff', padding: 8, borderRadius: 8 }}
                />
              </div>
            )}

            {pix?.qr_code && (
              <div style={{ marginTop: 14 }}>
                <textarea
                  readOnly
                  value={pix.qr_code}
                  style={{
                    width: '100%',
                    minHeight: 90,
                    boxSizing: 'border-box',
                    padding: 10,
                    borderRadius: 8,
                    background: '#fff',
                    color: '#111',
                    overflowWrap: 'anywhere'
                  }}
                />
                <button
                  onClick={() => navigator.clipboard.writeText(pix.qr_code!)}
                  style={{
                    width: '100%',
                    padding: 12,
                    marginTop: 8,
                    border: 0,
                    borderRadius: 8,
                    background: '#7c3aed',
                    color: '#fff',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Copiar código PIX
                </button>
              </div>
            )}

            <p style={{ fontSize: 12, color: '#c9c9d5', marginBottom: 0 }}>
              Os créditos serão liberados após a confirmação do pagamento.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

