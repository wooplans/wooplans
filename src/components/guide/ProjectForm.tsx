"use client";

import { useState } from "react";

type Question = { key: string; label: string; options: { value: string; label: string }[] };

/**
 * Une question par écran, de gros boutons à toucher ; après la quatrième, un dernier écran facultatif : un mot libre sur
 * le projet (lu par Tao et par l'IA). Le bouton (« Voir les maisons » si rien n'est écrit) envoie le formulaire et ouvre le catalogue.
 */
export function ProjectForm({ id, questions }: { id: string; questions: Question[] }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);

  function choose(key: string, value: string) {
    setAnswers({ ...answers, [key]: value });
    setStep(step + 1);
  }

  async function send() {
    const next = { ...answers, comment: comment.trim() };
    setSending(true);
    setError(null);
    const res = await fetch("/api/mon-projet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...next }) }).catch(() => null);
    const json = (await res?.json().catch(() => null)) as { redirect?: string; error?: string } | null;
    if (json?.redirect) {
      window.location.href = json.redirect;
      return;
    }
    setSending(false);
    setError(json?.error ?? "La connexion a échoué. Touchez à nouveau le bouton.");
  }

  if (step >= questions.length) {
    return (
      <div className="mt-8">
        <div className="flex gap-1.5" aria-hidden>
          {questions.map((item) => (
            <span key={item.key} className="h-1.5 flex-1 rounded-full bg-highlight" />
          ))}
        </div>
        <p className="mt-4 text-sm text-white/70">Dernière étape, facultative</p>
        <h2 className="mt-1 text-xl font-semibold">Un mot sur votre projet ?</h2>
        <p className="mt-1 text-sm text-white/70">Votre terrain, la ville, ce qui compte pour vous, une question. Tao le lit avant de vous répondre.</p>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={1000}
          rows={5}
          disabled={sending}
          placeholder="Ex. : j'ai un terrain de 400 m² à Bingerville, je voudrais une villa avec 4 chambres."
          className="mt-4 w-full rounded-xl border-2 border-white/30 bg-white/10 p-4 text-base text-white placeholder:text-white/50 focus:border-highlight focus:outline-none"
        />
        <div className="mt-4 grid gap-3">
          <button
            type="button"
            disabled={sending}
            onClick={() => void send()}
            className="rounded-xl bg-highlight px-5 py-4 text-lg font-semibold text-primary transition active:scale-[0.99] disabled:opacity-60"
          >
            {sending ? "Un instant…" : comment.trim() ? "Envoyer et voir les maisons" : "Voir les maisons"}
          </button>
        </div>
        <div className="mt-5 flex items-center justify-between text-sm">
          {!sending ? (
            <button type="button" onClick={() => setStep(step - 1)} className="text-white/80 underline">
              ← Question précédente
            </button>
          ) : (
            <span />
          )}
        </div>
        {error ? <p className="mt-3 rounded-lg bg-white/15 p-3 text-sm">{error}</p> : null}
      </div>
    );
  }

  const q = questions[step];
  return (
    <div className="mt-8">
      <div className="flex gap-1.5" aria-hidden>
        {questions.map((item, i) => (
          <span key={item.key} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-highlight" : "bg-white/25"}`} />
        ))}
      </div>
      <p className="mt-4 text-sm text-white/70">
        Question {step + 1} sur {questions.length}
      </p>
      <h2 className="mt-1 text-xl font-semibold">{q.label}</h2>
      <div className="mt-5 grid gap-3">
        {q.options.map((o) => (
          <button
            key={o.value}
            type="button"
            disabled={sending}
            onClick={() => choose(q.key, o.value)}
            className={`rounded-xl border-2 px-5 py-4 text-left text-lg font-semibold transition active:scale-[0.99] disabled:opacity-60 ${
              answers[q.key] === o.value ? "border-highlight bg-white text-primary" : "border-white/30 bg-white/10 hover:bg-white/20"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div className="mt-5 flex items-center justify-between text-sm">
        {step > 0 && !sending ? (
          <button type="button" onClick={() => setStep(step - 1)} className="text-white/80 underline">
            ← Question précédente
          </button>
        ) : (
          <span />
        )}
      </div>
      {error ? <p className="mt-3 rounded-lg bg-white/15 p-3 text-sm">{error}</p> : null}
    </div>
  );
}
