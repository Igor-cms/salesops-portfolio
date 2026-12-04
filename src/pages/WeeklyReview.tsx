// O Check-out Semanal virou a aba "Semanal" da Reunião Diária
// (docs/simplificacao-navegacao.md). Rota antiga redireciona.
import { Navigate } from 'react-router-dom';

export default function WeeklyReview() {
  return <Navigate to="/daily-meeting?ritual=semanal" replace />;
}
