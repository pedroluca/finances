import { currentLanguage, i18n } from '../i18n';

export const PHP_API_URL = 'https://api-finances.pedroluca.dev.br';

/** Erro de uma chamada à API, com o status HTTP (401 = a sessão não vale mais) */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

let unauthorizedHandler: (() => void) | null = null;

/** O auth store registra aqui o que fazer quando o servidor recusa a sessão (sair da conta) */
export function setUnauthorizedHandler(handler: () => void) {
  unauthorizedHandler = handler;
}

/** Sessão salva pelo auth store (persist do zustand em 'auth-storage') */
function readSession(): { token: string | null; userId: number | null } {
  const authStorage = localStorage.getItem('auth-storage');
  if (!authStorage) return { token: null, userId: null };
  try {
    const parsed = JSON.parse(authStorage);
    return { token: parsed.state?.token ?? null, userId: parsed.state?.user?.id ?? null };
  } catch (e) {
    console.error('Erro ao parsear auth storage:', e);
    return { token: null, userId: null };
  }
}

export async function phpApiRequest(endpoint: string, options: RequestInit = {}) {
  const { token, userId } = readSession();

  // Adicionar user_id à URL se for GET e não tiver user_id
  let url = `${PHP_API_URL}/${endpoint}`;
  if (userId && options.method === 'GET' && !url.includes('user_id=')) {
    const separator = url.includes('?') ? '&' : '?';
    url += `${separator}user_id=${userId}`;
  }

  // Para POST/PUT, adicionar user_id no body se não existir
  let body = options.body;
  if (userId && (options.method === 'POST' || options.method === 'PUT') && body) {
    try {
      const bodyObj = JSON.parse(body as string);
      if (!bodyObj.user_id) {
        bodyObj.user_id = userId;
        body = JSON.stringify(bodyObj);
      }
    } catch (e) {
      // Se não conseguir parsear, não modifica
    }
  }

  // Adicionar token no header se existir
  const headers: Record<string, string> = {
    // A API responde as mensagens no idioma do app
    'Accept-Language': currentLanguage(),
    ...options.headers as Record<string, string>,
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
    body
  });
  const data = await response.json();
  if (!response.ok) {
    // Sessão que o servidor não aceita mais (saiu em outro lugar, trocou a senha, meses sem uso,
    // ou o token do formato antigo): sai da conta. Só se ainda for a sessão atual, para uma
    // resposta atrasada não derrubar um login novo.
    if (response.status === 401 && token && token === readSession().token) {
      unauthorizedHandler?.();
    }
    throw new ApiError(data.message || data.error || i18n.t('errors.http', { status: response.status }), response.status);
  }
  return data;
}
