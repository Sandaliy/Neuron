import { ArrowRight, Check } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { checkTypedAnswer, spellingFeedback } from '@neuron/shared';

import { useTranslate } from '../i18n/locale';

import { Button } from './button';
import { Input } from './input';
import { captureLearningReveal } from './learning-card';

/** Feedback belongs to the submitted response, never to the scheduling decision. */
export function TypedResponse({
  value,
  onChange,
  answer,
  alternatives = [],
  language,
  revealed,
  onReveal,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly answer: string;
  readonly alternatives?: readonly string[];
  readonly language: string | undefined;
  readonly revealed: boolean;
  readonly onReveal: () => void;
}) {
  const t = useTranslate();
  const inputId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);
  const [submittedText, setSubmittedText] = useState<string>();
  if (!revealed && submittedText !== undefined) setSubmittedText(undefined);
  const composing = useRef(false);
  useEffect(() => {
    if (!revealed) submitted.current = false;
  }, [revealed, answer]);
  function check(input?: HTMLInputElement | null) {
    const text = input?.value ?? value;
    if (submitted.current || revealed || composing.current || !text.trim()) return;
    submitted.current = true;
    if (input) captureLearningReveal(input);
    // Capture the DOM value before blur can replace the focused composition.
    // Submission commits the live text even if blur ends native editing.
    input?.blur();
    flushSync(() => {
      setSubmittedText(text);
      onChange(text);
      onReveal();
    });
  }
  // Mobile editing can deliver insertion independently of keyboard events.
  const handleInsertion = useEffectEvent((event: Event) => {
    const input = event as InputEvent;
    if (input.isComposing || composing.current || !(event.target instanceof HTMLInputElement))
      return;
    if (
      input.inputType !== 'insertLineBreak' &&
      input.inputType !== 'insertParagraph' &&
      !(event.type === 'textInput' && (input.data === '\n' || input.data === '\r'))
    )
      return;
    event.preventDefault();
    check(event.target);
  });
  useEffect(() => {
    if (revealed) return;
    const form = formRef.current;
    const insertion = (event: Event) => handleInsertion(event);
    form?.addEventListener('beforeinput', insertion);
    form?.addEventListener('textInput', insertion);
    return () => {
      form?.removeEventListener('beforeinput', insertion);
      form?.removeEventListener('textInput', insertion);
    };
  }, [revealed]);
  if (revealed) {
    if (submittedText === undefined) return null;
    return (
      <TypedFeedback
        text={submittedText}
        answer={answer}
        alternatives={alternatives}
        language={language}
      />
    );
  }

  return (
    <form
      ref={formRef}
      className="neu-response grid shrink-0 grid-cols-[minmax(0,1fr)_44px] items-center gap-8"
      onSubmit={(event) => {
        event.preventDefault();
        check(event.currentTarget.elements.namedItem('typed-answer') as HTMLInputElement | null);
      }}
    >
      <label htmlFor={inputId} className="sr-only">
        {t('study.typeAnswer')}
      </label>
      <Input
        id={inputId}
        data-typed-answer=""
        name="typed-answer"
        value={value}
        placeholder={t('study.typeAnswer')}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="done"
        maxLength={500}
        onChange={(event) => onChange(event.target.value)}
        onBlur={(event) => {
          if (!submitted.current) onChange(event.currentTarget.value);
        }}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
        }}
        onKeyDown={(event) => {
          if (
            event.key !== 'Enter' ||
            event.nativeEvent.isComposing ||
            composing.current ||
            event.keyCode === 229
          )
            return;
          event.preventDefault();
          check(event.currentTarget);
        }}
      />
      <Button
        type="submit"
        variant="primary"
        className="size-44 touch-none p-8"
        aria-label={t('study.checkAnswer')}
        title={t('study.checkAnswer')}
        disabled={!value.trim()}
        onPointerDown={(event) => {
          event.preventDefault();
          // A drag off the control should end at the release target.
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            event.currentTarget.releasePointerCapture(event.pointerId);
        }}
      >
        <ArrowRight size={20} aria-hidden="true" />
      </Button>
    </form>
  );
}

function TypedFeedback({
  text: checkedText,
  answer,
  alternatives,
  language,
}: {
  readonly text: string;
  readonly answer: string;
  readonly alternatives: readonly string[];
  readonly language: string | undefined;
}) {
  const t = useTranslate();
  const comparison = spellingFeedback(checkedText, answer, alternatives, language);
  const outcome = checkTypedAnswer(checkedText, answer, alternatives, language);
  const accepted = outcome === 'exact' || outcome === 'correct';
  const errors = comparison.parts.filter((part) => part.kind !== 'correct');
  const result = accepted
    ? t('study.answerAccepted')
    : outcome === 'incorrect'
      ? t('study.answerIncorrect')
      : errors.length === 1
        ? t(
            errors[0]!.kind === 'extra'
              ? 'study.extraLetter'
              : errors[0]!.kind === 'missing'
                ? 'study.missingLetter'
                : 'study.changedLetter',
          )
        : t('study.answerChanges', { count: errors.length });
  const parts =
    outcome === 'incorrect'
      ? [{ kind: 'incorrect' as const, text: checkedText }]
      : comparison.parts;
  return (
    <div role="status" className="neu-response neu-reveal flex shrink-0 flex-col gap-8">
      <div
        className="neu-spelling rounded-12 bg-input px-16 py-12 text-20"
        aria-label={`${t('study.yourAnswer')}: ${checkedText}. ${result}`}
      >
        {parts.map((part, index) => (
          <span
            key={index}
            aria-hidden="true"
            className={
              part.kind === 'correct'
                ? 'text-correct'
                : 'text-error underline decoration-2 underline-offset-4'
            }
          >
            {part.kind === 'missing' ? (
              <span className="inline-block border-b-2 border-dotted">{part.text}</span>
            ) : (
              part.text
            )}
          </span>
        ))}
      </div>
      <p className="flex items-center gap-4 text-13 text-secondary">
        {accepted && <Check size={16} className="text-correct" aria-hidden="true" />}
        {result}
      </p>
      <span className="sr-only">
        {comparison.answer}.{' '}
        {errors
          .map((part) =>
            t(`study.spelling.${part.kind}`, {
              text: part.text,
              expected: part.expected ?? part.text,
            }),
          )
          .join(' ')}
      </span>
    </div>
  );
}
