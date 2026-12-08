import { badRequest, conflict, notFound, serverError } from '@/lib/api/response';
import { ComplaintError } from './case-service';
export function complaintResponse(error: unknown) {
  if (error instanceof ComplaintError) {
    if (error.code === 'BAD_REQUEST') return badRequest(error.message);
    if (error.code === 'NOT_FOUND') return notFound(error.message);
    return conflict(error.message);
  }
  if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return conflict('Registro duplicado');
  return serverError('Error en módulo de quejas', error);
}
