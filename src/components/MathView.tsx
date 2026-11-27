import React, { useMemo } from 'react';
import katex from 'katex';

interface MathViewProps {
  content: string;
  className?: string;
  inline?: boolean;
}

const MAX_KATEX_CACHE = 300;
const katexCache = new Map<string, string>();

function renderKatexCached(math: string, displayMode: boolean): string {
  const trimmed = math.trim();
  const key = `${displayMode ? 'D' : 'I'}:${trimmed}`;
  const cached = katexCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const rendered = katex.renderToString(trimmed, {
    displayMode,
    throwOnError: false,
    strict: false,
  });
  if (katexCache.size >= MAX_KATEX_CACHE) {
    const oldestKey = katexCache.keys().next().value;
    if (oldestKey !== undefined) katexCache.delete(oldestKey);
  }
  katexCache.set(key, rendered);
  return rendered;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Automatically wraps unescaped LaTeX math formulas or symbols with $...$
 * so that students always see formatted math instead of raw LaTeX code.
 */
function autoFormatLatex(text: string): string {
  if (!text) return '';

  const trimmed = text.trim();
  if (
    !trimmed.includes('$') &&
    (trimmed.startsWith('\\begin{') ||
      trimmed.startsWith('\\frac') ||
      trimmed.startsWith('\\sqrt') ||
      trimmed.startsWith('\\Delta') ||
      trimmed.includes('\\frac{') ||
      trimmed.includes('\\sqrt{') ||
      trimmed.includes('\\begin{cases}') ||
      trimmed.includes('\\pm') ||
      trimmed.includes('\\Delta') ||
      trimmed.includes('\\cdot') ||
      trimmed.includes('\\times') ||
      trimmed.includes('\\int_') ||
      /^[a-zA-Z0-9_\^\+\-\*\/\=\(\)\s\\]+=[a-zA-Z0-9_\^\+\-\*\/\=\(\)\s\\]+$/.test(trimmed))
  ) {
    if (trimmed.startsWith('\\begin{cases}') || trimmed.startsWith('\\begin{aligned}')) {
      return `$$${trimmed}$$`;
    }
    return `$${trimmed}$`;
  }

  let processed = text;

  // Protect existing $$...$$ and $...$
  const tokens: string[] = [];
  processed = processed.replace(/(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$)/g, (match) => {
    tokens.push(match);
    return `___MATH_TOKEN_${tokens.length - 1}___`;
  });

  // Auto-wrap unescaped \begin{cases} ... \end{cases}
  processed = processed.replace(/(\\begin\{cases\}[\s\S]*?\\end\{cases\})/g, '$$$1$$');

  // Auto-wrap unescaped LaTeX commands and formulas
  processed = processed.replace(/(\\[a-zA-Z]+(?:\{[^{}]*\}|\[[^\[\]]*\])*)/g, (match) => {
    return `$${match}$`;
  });

  // Restore protected math tokens
  processed = processed.replace(/___MATH_TOKEN_(\d+)___/g, (_, idx) => tokens[parseInt(idx, 10)] || '');

  return processed;
}

const MathViewComponent: React.FC<MathViewProps> = ({ content, className = '', inline = false }) => {
  const renderedHtml = useMemo(() => {
    if (!content) return '';

    try {
      let text = autoFormatLatex(content);
      const renderedSegments: string[] = [];
      const stash = (html: string) => {
        renderedSegments.push(html);
        return `___RENDERED_SEG_${renderedSegments.length - 1}___`;
      };

      // 1. Replace display math $$...$$
      text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_, math) => {
        try {
          const rendered = renderKatexCached(math, true);
          return stash(`<div class="math-block-container my-3 py-1 text-center overflow-x-auto select-text">${rendered}</div>`);
        } catch {
          return stash(`<div class="my-2 text-center text-slate-700 font-mono">${escapeHtml(math)}</div>`);
        }
      });

      // 2. Replace inline math $...$
      text = text.replace(/\$([^\$\n]+?)\$/g, (_, math) => {
        try {
          const rendered = renderKatexCached(math, false);
          return stash(`<span class="inline-math px-1 py-0.5 text-slate-900 font-medium">${rendered}</span>`);
        } catch {
          return stash(`<span class="font-mono text-slate-800">${escapeHtml(math)}</span>`);
        }
      });

      // 3. Safely escape remaining plain text (preserves math inequalities like x < 5 and prevents HTML injection)
      text = escapeHtml(text);

      // 4. Format basic markdown: **bold**, *italic*
      text = text.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-slate-900">$1</strong>');
      text = text.replace(/\*([^*]+)\*/g, '<em class="italic text-slate-800">$1</em>');

      // 5. Restore rendered KaTeX segments
      const restore = (s: string) =>
        s.replace(/___RENDERED_SEG_(\d+)___/g, (_, idx) => renderedSegments[parseInt(idx, 10)] || '');

      if (inline) {
        return restore(text);
      }

      text = text
        .split('\n\n')
        .map((paragraph) => {
          const restored = restore(paragraph);
          if (restored.startsWith('<div class="math-block-container"')) {
            return restored;
          }
          const formatted = restored.replace(/\n/g, '<br/>');
          return `<div class="mb-2 leading-relaxed">${formatted}</div>`;
        })
        .join('');

      return text;
    } catch (e) {
      console.warn('KaTeX render warning:', e);
      return escapeHtml(content);
    }
  }, [content, inline]);

  if (inline) {
    return (
      <span
        className={`inline-math-wrapper ${className}`}
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
    );
  }

  return (
    <div
      className={`math-content text-slate-800 break-words leading-relaxed ${className}`}
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
    />
  );
};

export const MathView = React.memo(MathViewComponent);

