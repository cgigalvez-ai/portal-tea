import { Link } from 'react-router';
export function NotFoundPage() {
  return (
    <div className="page not-found">
      <span className="eyebrow">ERROR 404</span>
      <h1>Página no encontrada</h1>
      <p>La página que buscas no existe. Regresa al inicio para explorar el portal.</p>
      <Link className="button primary" to="/">
        Volver al inicio
      </Link>
    </div>
  );
}
