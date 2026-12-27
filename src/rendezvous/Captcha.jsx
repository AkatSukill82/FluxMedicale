import React, { useEffect, useRef } from 'react';

/** Une réponse de Cloudflare ne dépasse pas cette longueur. */
const MAX_TOKEN = 2048;

/**
 * Vérification anti-robot, dans un cadre à part : voir public/captcha.js.
 *
 * @param {(token: string) => void} onToken  réponse à joindre à la demande ; vide si elle a expiré
 * @param {() => void} onFail  le captcha ne s'affiche pas, ou refuse cet appareil
 */
export default function Captcha({ siteKey, language, title, onToken, onFail }) {
  const frame = useRef(null);

  useEffect(() => {
    const listen = ({ origin, source, data }) => {
      if (origin !== window.location.origin || source !== frame.current?.contentWindow) return;
      if (data?.captcha === 'done' && typeof data.token === 'string' && data.token.length <= MAX_TOKEN) onToken(data.token);
      if (data?.captcha === 'expired') onToken('');
      if (data?.captcha === 'failed') onFail();
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [onToken, onFail]);

  return <iframe ref={frame} title={title} src={`/captcha.html?${new URLSearchParams({ cle: siteKey, langue: language })}`} className="h-[4.5rem] w-full min-w-[300px]" />;
}
