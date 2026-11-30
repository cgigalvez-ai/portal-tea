import { useRef, useState } from 'react';
import type { Accreditation } from '../domain/models';
import { canEditDossier } from '../domain/reviewWorkflow';
import { persistence, saveDraft } from '../services/session';
export function usePilotActions(record: Accreditation, setMessage: (message: string) => void) {
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [phase, setPhase] = useState<'saving' | 'sending' | null>(null);
  const locked = useRef(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'success'; text: string } | null>(
    null,
  );
  type Command = Parameters<typeof persistence.review>[1];
  async function run(command: Command | Command[]) {
    if (locked.current) return false;
    locked.current = true;
    setFeedback(null);
    setMessage('');
    setSubmitting(
      (Array.isArray(command) ? command : [command]).some((c) => c.action === 'presentar'),
    );
    setBusy(true);
    try {
      setPhase('saving');
      if (canEditDossier(record)) await saveDraft(record.id);
      setPhase('sending');
      for (const item of Array.isArray(command) ? command : [command]) {
        await persistence.review(record.id, item);
      }
      const last = Array.isArray(command) ? command.at(-1) : command;
      const message =
        last?.action === 'presentar'
          ? record.type === 'pemp-equipment'
            ? 'Registro enviado correctamente a evaluación.'
            : 'Registro enviado correctamente a revisión documental.'
          : last?.action === 'acreditar-equipo'
            ? 'Equipo acreditado. Certificado disponible para descargar.'
            : last?.action === 'acreditar-operador'
              ? 'Operador acreditado para los equipos asociados.'
              : last?.action === 'rechazar'
                ? 'Expediente rechazado. El motivo quedó registrado.'
                : last?.action === 'observar'
                  ? 'Observaciones enviadas correctamente. El expediente quedó disponible para subsanación.'
                  : last?.action === 'iniciar-revision'
                    ? 'Revisión iniciada.'
                    : last?.action === 'resolver'
                      ? 'Subsanación marcada como corregida.'
                      : last?.action === 'responder'
                        ? 'Explicación de la corrección guardada.'
                        : 'Resultado de revisión guardado.';
      setMessage(message);
      setFeedback({ kind: 'success', text: message });
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No se pudo registrar la revisión.';
      setFeedback({ kind: 'error', text: message });
      return false;
    } finally {
      setBusy(false);
      setSubmitting(false);
      setPhase(null);
      locked.current = false;
    }
  }
  return { busy, phase, submitting, feedback, run };
}
