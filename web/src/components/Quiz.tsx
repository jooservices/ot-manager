import { type ReactNode, useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useApp } from "../state/AppState";
import type { QuizQuestion } from "../types";

const KEY = "ot-manager:quiz-minutes";
const DEFAULT_MINUTES = 15;

/** Minutes between two questions: 15 unless this tab was told otherwise (used by the browser tests). */
function minutes(): number {
  try {
    const n = Number(sessionStorage.getItem(KEY));
    return n > 0 ? n : DEFAULT_MINUTES;
  } catch {
    return DEFAULT_MINUTES;
  }
}

/** The wait before the next question: about the interval, a fifth shorter or longer by chance, so it cannot be predicted. */
export const nextDelay = (m: number, random: number): number => Math.round(m * 60_000 * (0.8 + 0.4 * random));

/**
 * Asks a question now and then (about every 15 minutes) while the application is open. The person has to pick the
 * right answer to go on: a wrong pick brings another question. The screen behind stays as it is, so nothing typed is lost.
 */
export function Quiz({ children }: { children: ReactNode }) {
  const [question, setQuestion] = useState<QuizQuestion | null>(null);
  const [wrong, setWrong] = useState(false);
  const [schedule, setSchedule] = useState(0);
  const on = useApp().boot?.quiz === true; // nothing is asked until the page knows it is wanted

  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => {
      api.quiz(0).then((q) => (q ? setQuestion(q) : setSchedule((n) => n + 1))).catch(() => setSchedule((n) => n + 1));
    }, nextDelay(minutes(), Math.random()));
    return () => clearTimeout(timer);
  }, [schedule, on]);

  const pick = useCallback(async (q: QuizQuestion, choice: string) => {
    let correct = false;
    try {
      correct = (await api.answer(q.id, choice)).correct;
    } catch {
      correct = false;
    }
    if (correct) {
      setQuestion(null);
      setWrong(false);
      setSchedule((n) => n + 1);
      return;
    }
    setWrong(true);
    const next = await api.quiz(q.id).catch(() => null);
    if (next) setQuestion(next);
  }, []);

  return (
    <>
      {children}
      {on && question && (
        <div className="overlay gate">
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="quizT">
            <h3 id="quizT">{question.text}</h3>
            {wrong && <p className="err" role="alert">Sai rồi. Chọn lại nè.</p>}
            <div className="quizopts">
              {question.options.map((o, i) => (
                <button key={o} type="button" className="btn" autoFocus={i === 0} onClick={() => void pick(question, o)}>{o}</button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
