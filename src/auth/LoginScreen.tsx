import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Logo } from '@/components/Logo';
import { Button, CAMPO } from '@/components/ui';

export function LoginScreen() {
  const [modo, setModo] = useState<'entrar' | 'cadastrar'>('entrar');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setErro('');
    setAviso('');
    setCarregando(true);
    try {
      if (modo === 'entrar') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password: senha });
        if (error) throw error;
        if (!data.session) setAviso('Conta criada. Confira seu e-mail para confirmar e depois entre.');
      }
    } catch (err) {
      setErro(traduzErro(err));
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="min-h-screen grid place-items-center bg-bg px-4 py-8">
      <div className="w-full max-w-sm flex flex-col items-center gap-6">
        <Logo width={200} className="rounded-xl" />

        <div className="w-full bg-card border border-line rounded-xl p-6">
          <h1 className="m-0 text-titulo font-semibold text-tx">{modo === 'entrar' ? 'Entrar' : 'Criar conta'}</h1>
          <p className="m-0 mt-1 mb-5 text-corpo text-dim">
            {modo === 'entrar' ? 'Acesse seu P&L na nuvem.' : 'Crie sua conta para salvar na nuvem.'}
          </p>

          <form onSubmit={enviar} className="flex flex-col gap-4">
            <label className="block">
              <span className="block text-legenda font-medium text-dim mb-2">E-mail</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`${CAMPO} w-full`}
              />
            </label>
            <label className="block">
              <span className="block text-legenda font-medium text-dim mb-2">Senha</span>
              <input
                type="password"
                required
                minLength={6}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className={`${CAMPO} w-full`}
              />
            </label>

            {erro && <div className="text-red text-legenda">{erro}</div>}
            {aviso && <div className="text-tx text-legenda">{aviso}</div>}

            <Button type="submit" variante="principal" carregando={carregando} className="w-full mt-1">
              {modo === 'entrar' ? 'Entrar' : 'Criar conta'}
            </Button>
          </form>

          <button
            onClick={() => {
              setModo(modo === 'entrar' ? 'cadastrar' : 'entrar');
              setErro('');
              setAviso('');
            }}
            className="w-full text-center mt-4 text-corpo text-dim hover:text-tx transition-colors"
          >
            {modo === 'entrar' ? 'Não tem conta? Criar agora' : 'Já tem conta? Entrar'}
          </button>
        </div>
      </div>
    </div>
  );
}


function traduzErro(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
  if (/already registered/i.test(msg)) return 'Este e-mail já tem conta. Faça login.';
  if (/password should be at least/i.test(msg)) return 'A senha precisa ter ao menos 6 caracteres.';
  return msg;
}
