import React, { Children, isValidElement, useEffect, useId, useRef, useState } from 'react';
import ReactMarkdown, { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkDirective from 'remark-directive';
import remarkFrontmatter from 'remark-frontmatter';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import rehypeSlug from 'rehype-slug';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import css from 'highlight.js/lib/languages/css';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import DOMPurify from 'dompurify';
import { useTheme } from '../../contexts/ThemeContext';
import { Braces, Check, Code2, Copy, Database, Terminal, XCircle } from 'lucide-react';
import 'katex/dist/katex.min.css';
import 'highlight.js/styles/github.css';

const languageLabels: Record<string, string> = {
  javascript: 'JS', js: 'JS', jsx: 'JSX', mjs: 'JS', cjs: 'JS',
  typescript: 'TS', ts: 'TS', tsx: 'TSX',
  python: 'Py', py: 'Py', python3: 'Py',
  cpp: 'C++', 'c++': 'C++', cc: 'C++', cxx: 'C++', c: 'C', csharp: 'C#', 'c#': 'C#', cs: 'C#',
  java: 'Java', jv: 'Java', go: 'Go', golang: 'Go', rust: 'Rust', rs: 'Rust', ruby: 'Ruby', rb: 'Ruby', php: 'PHP',
  swift: 'Swift', kotlin: 'Kt', kt: 'Kt', dart: 'Dart', scala: 'Scala', r: 'R', lua: 'Lua', perl: 'Perl', pl: 'Perl',
  html: 'HTML', xml: 'XML', css: 'CSS', scss: 'SCSS', sass: 'Sass', less: 'Less', markdown: 'MD', md: 'MD',
  json: 'JSON', jsonc: 'JSONC', yaml: 'YAML', yml: 'YAML', toml: 'TOML', ini: 'INI', csv: 'CSV',
  sql: 'SQL', graphql: 'GQL', gql: 'GQL', protobuf: 'Proto', proto: 'Proto',
  bash: 'SH', sh: 'SH', shell: 'CLI', terminal: 'CLI', console: 'CLI', command: 'CLI', cmd: 'CLI',
  powershell: 'PS', pwsh: 'PS', ps1: 'PS', batch: 'BAT', bat: 'BAT', dockerfile: 'Docker', makefile: 'Make',
};
const terminalLanguages = new Set(['bash', 'sh', 'shell', 'terminal', 'console', 'command', 'cmd', 'powershell', 'pwsh', 'ps1', 'batch', 'bat']);
const dataLanguages = new Set(['json', 'jsonc', 'yaml', 'yml', 'toml', 'ini', 'csv', 'protobuf', 'proto']);

interface MarkdownViewerProps {
  content: string | null | undefined;
  className?: string;
  compact?: boolean;
}

const markdownSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames || []), 'aside', 'caption', 'details', 'summary'],
  attributes: {
    ...defaultSchema.attributes,
    '*': [...(defaultSchema.attributes?.['*'] || []), 'id', 'className', 'role'],
    code: [
      ...(defaultSchema.attributes?.code || []).filter((attribute) => (Array.isArray(attribute) ? attribute[0] : attribute) !== 'className'),
      ['className', /^language-./, /^markdown-code-copy-/, 'math-inline', 'math-display']
    ],
    h1: ['id'], h2: ['id'], h3: ['id'], h4: ['id'], h5: ['id'], h6: ['id'],
    div: ['className'], aside: ['className'], section: ['className'],
    input: [...(defaultSchema.attributes?.input || []), 'type', 'checked', 'disabled']
  },
};

const repairFragmentTargets = () => (tree: any) => {
  const ids = new Set<string>();
  const collect = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (typeof node.properties?.id === 'string') ids.add(node.properties.id);
    (node.children || []).forEach(collect);
  };
  collect(tree);
  const repair = (node: any) => {
    if (!node || typeof node !== 'object') return;
    const href = node.properties?.href;
    if (typeof href === 'string' && href.startsWith('#')) {
      let fragment = href.slice(1);
      try { fragment = decodeURIComponent(fragment); } catch { /* Keep malformed fragments inert. */ }
      if (!ids.has(fragment)) {
        const target = [...ids].find((id) => id.endsWith(fragment));
        if (target) node.properties.href = `#${target}`;
      }
    }
    (node.children || []).forEach(repair);
  };
  repair(tree);
};

const extractHeadingIds = () => (tree: any) => {
  const visit = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'heading' && node.children?.length) {
      const last = node.children[node.children.length - 1];
      if (last.type === 'text') {
        const match = last.value.match(/\s+\{([^{}]+)\}\s*$/);
        if (match) {
          const attributes = match[1].trim().split(/\s+/);
          const id = attributes.find((attribute: string) => attribute.startsWith('#'))?.slice(1);
          const classes = attributes
            .filter((attribute: string) => attribute.startsWith('.'))
            .map((attribute: string) => attribute.slice(1))
            .filter((className: string) => /^[A-Za-z_][\w-]*$/.test(className));

          last.value = last.value.slice(0, match.index).trimEnd();
          node.data ||= {};
          node.data.hProperties ||= {};
          if (id && /^[\w:.-]+$/.test(id)) node.data.hProperties.id = id;
          if (classes.length) {
            const existing = node.data.hProperties.className || [];
            node.data.hProperties.className = [...new Set([...(Array.isArray(existing) ? existing : [existing]), ...classes])];
          }
        }
      }
    }
    (node.children || []).forEach(visit);
  };
  visit(tree);
};

const renderCallouts = () => (tree: any) => {
  const visit = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'blockquote' && node.children?.[0]?.type === 'paragraph') {
      const firstText = node.children[0].children?.[0];
      const callout = firstText?.value?.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i);
      if (callout) {
        firstText.value = firstText.value.replace(callout[0], '');
        node.data ||= {};
        node.data.hProperties = { className: ['markdown-callout', `markdown-callout--${callout[1].toLowerCase()}`], role: 'note' };
      }
    }
    if (node.type === 'containerDirective' && ['note', 'warning', 'tip', 'important', 'caution'].includes(node.name)) {
      node.data ||= {};
      node.data.hName = 'aside';
      node.data.hProperties = { className: ['markdown-callout', `markdown-callout--${node.name}`], role: 'note' };
    }
    if (node.type === 'containerDirective' && node.attributes?.title) {
      node.data ||= {};
      node.data.hName = 'aside';
      node.data.hProperties = { className: ['markdown-callout', `markdown-callout--${node.name || 'warning'}`], role: 'note' };
      const title = node.attributes.title;
      if (title) node.children = [{ type: 'paragraph', data: { hName: 'strong', hProperties: { className: ['markdown-callout__title'] } }, children: [{ type: 'text', value: title }] }, ...(node.children || [])];
    }
    if (node.type === 'leafDirective' && ['note', 'warning', 'tip', 'important', 'caution'].includes(node.name)) {
      node.data ||= {};
      node.data.hName = 'aside';
      node.data.hProperties = { className: ['markdown-callout', `markdown-callout--${node.name}`], role: 'note' };
    }
    (node.children || []).forEach(visit);
  };
  visit(tree);
};

const codeLanguages = {
  bash,
  sh: bash,
  shell: bash,
  c,
  cpp,
  'c++': cpp,
  css,
  java,
  javascript,
  js: javascript,
  json,
  markdown,
  md: markdown,
  python,
  py: python,
  sql,
  postgres: sql,
  postgresql: sql,
  typescript,
  ts: typescript,
  xml,
  html: xml,
  svg: xml
};

const safeUrlTransform = (url: string) => {
  const value = url.trim();
  if (/^(https?:|mailto:|tel:)/i.test(value)) return value;
  if (/^(\/|\.\/|\.\.\/|#|\?)/.test(value)) return value;
  if (/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(value)) return value;
  return '';
};

let mermaidModule: Promise<typeof import('mermaid')> | null = null;
let mermaidInitializedTheme: 'light' | 'dark' | null = null;

const MermaidBlock: React.FC<{ source: string }> = ({ source }) => {
  const { theme } = useTheme();
  const id = `studytrack-mermaid-${useId().replace(/:/g, '')}`;
  const previousSource = useRef(source);
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (previousSource.current !== source) {
      previousSource.current = source;
      setSvg('');
    }
    setFailed(false);

    mermaidModule ??= import('mermaid');
    mermaidModule
      .then(async (module) => {
        const mermaid = module.default;
        if (mermaidInitializedTheme !== theme) {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'strict',
            theme: theme === 'dark' ? 'dark' : 'neutral',
            htmlLabels: false,
            suppressErrorRendering: true,
            secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'suppressErrorRendering', 'maxEdges']
          });
          mermaidInitializedTheme = theme;
        }
        const rendered = await mermaid.render(id, source);
        const cleanSvg = DOMPurify.sanitize(rendered.svg, {
          USE_PROFILES: { svg: true, svgFilters: true }
        });
        if (!cancelled) setSvg(cleanSvg);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [id, source, theme]);

  if (failed) {
    return (
      <div className="markdown-viewer__diagram-error">
        <p>Diagram could not be rendered. Source:</p>
        <pre><code>{source}</code></pre>
      </div>
    );
  }

  if (!svg) {
    return <pre className="markdown-viewer__diagram-loading"><code>{source}</code></pre>;
  }

  return <div className="markdown-viewer__diagram" role="img" aria-label="Mermaid diagram" dangerouslySetInnerHTML={{ __html: svg }} />;
};

const getCodeText = (node: React.ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(getCodeText).join('');
  if (isValidElement<{ children?: React.ReactNode }>(node)) return getCodeText(node.props.children);
  return '';
};

const markMarkdownCodeBlocks = (markerClass: string) => () => (tree: any) => {
  const visit = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'code') {
      node.data ||= {};
      node.data.hProperties ||= {};
      const classes = node.data.hProperties.className || [];
      const classNames = Array.isArray(classes) ? classes : [classes];
      if (node.lang && !classNames.some((className: string) => className.startsWith('language-'))) {
        classNames.unshift(`language-${node.lang}`);
      }
      node.data.hProperties.className = [...classNames, markerClass];
    }
    (node.children || []).forEach(visit);
  };
  visit(tree);
};

const CopyableCodeBlock: React.FC<{
  code: string;
  language?: string;
  children: React.ReactNode;
  preProps: React.HTMLAttributes<HTMLPreElement>;
}> = ({ code, language, children, preProps }) => {
  const normalizedLanguage = language?.toLowerCase() || '';
  const LanguageIcon = terminalLanguages.has(normalizedLanguage)
    ? Terminal
    : normalizedLanguage === 'sql'
      ? Database
      : dataLanguages.has(normalizedLanguage)
        ? Braces
        : Code2;
  const [feedback, setFeedback] = useState<'idle' | 'success' | 'error'>('idle');
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
  }, []);

  const copyCode = async () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
    try {
      await navigator.clipboard.writeText(code);
      setFeedback('success');
    } catch {
      setFeedback('error');
    }
    resetTimer.current = setTimeout(() => setFeedback('idle'), 1800);
  };

  return (
    <div className="markdown-code-block">
      <div className="markdown-code-block__toolbar">
        <span className="markdown-code-block__language" title={language || 'Code'} aria-label={`Code language: ${language || 'Code'}`}>
          <LanguageIcon aria-hidden="true" />
          <span>{languageLabels[language?.toLowerCase() || ''] || language || 'Code'}</span>
        </span>
        <button
          type="button"
          className={`markdown-code-block__copy${feedback === 'success' ? ' is-success' : feedback === 'error' ? ' is-error' : ''}`}
          onClick={copyCode}
          aria-label="Copy code"
          title="Copy code"
        >
          {feedback === 'success' ? <Check aria-hidden="true" /> : feedback === 'error' ? <XCircle aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </button>
      </div>
      <div className="markdown-code-block__scroll">
        <pre {...preProps}>{children}</pre>
      </div>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {feedback === 'success' ? 'Copied' : feedback === 'error' ? 'Couldn’t copy' : ''}
      </span>
    </div>
  );
};

const createComponents = (markerClass: string): Components => ({
  pre({ children, ...props }) {
    const child = Children.toArray(children).find(isValidElement);
    if (isValidElement<{ className?: string; children?: React.ReactNode }>(child)) {
      const childClassNames = child.props.className?.split(/\s+/) || [];
      const language = child.props.className?.match(/language-([\w-]+)/)?.[1];
      if (language?.toLowerCase() === 'mermaid') {
        return <MermaidBlock source={getCodeText(child.props.children).replace(/\n$/, '')} />;
      }
      if (childClassNames.includes(markerClass)) {
        return <CopyableCodeBlock code={getCodeText(child.props.children)} language={language} preProps={props}>{children}</CopyableCodeBlock>;
      }
    }
    return <pre {...props}>{children}</pre>;
  },
  code({ className, children, ...props }) {
    return <code className={className} {...props}>{children}</code>;
  },
  a({ href, children, ...props }) {
    const isFragment = href?.startsWith('#');
    return (
      <a href={href} {...props} {...(isFragment ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
        {children}
      </a>
    );
  },
  table({ children, ...props }) {
    return <div className="markdown-table-scroll" role="region" aria-label="Scrollable table" tabIndex={0}><table {...props}>{children}</table></div>;
  },
  img({ src, alt, ...props }) {
    if (!src) return null;
    return <img src={src} alt={alt || ''} loading="lazy" decoding="async" {...props} />;
  }
});

const normalizeCalloutSyntax = (markdown: string) => {
  const lines = markdown.split('\n');
  const output: string[] = [];
  let fence: { marker: string; size: number } | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!fence) fence = { marker, size: fenceMatch[1].length };
      else if (marker === fence.marker && fenceMatch[1].length >= fence.size) fence = null;
      output.push(line);
      continue;
    }
    if (fence) {
      output.push(line);
      continue;
    }

    const admonition = line.match(/^!!!\s+(\w+)(?:\s+"([^"]*)")?\s*$/);
    if (admonition) {
      const kind = ['note', 'warning', 'tip', 'important', 'caution'].includes(admonition[1].toLowerCase()) ? admonition[1].toLowerCase() : 'note';
      const title = admonition[2] ? `{title="${admonition[2].replace(/"/g, '&quot;')}"}` : '';
      output.push(`:::${kind}${title}`);

      let next = index + 1;
      const body: string[] = [];
      while (next < lines.length && (/^(?: {4}|\t)/.test(lines[next]) || (!lines[next].trim() && /^(?: {4}|\t)/.test(lines[next + 1] || '')))) {
        body.push(lines[next].replace(/^(?: {4}|\t)/, ''));
        next += 1;
      }
      if (body.length) {
        output.push(...body);
        if (lines[next]?.trim() === '!!!') next += 1;
        output.push(':::');
        index = next - 1;
      }
      continue;
    }

    if (/^!!!\s*$/.test(line)) output.push(':::');
    else output.push(line.replace(/^(:::+)\s+(\w+)/, '$1$2'));
  }

  return output.join('\n');
};

export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({ content, className = '', compact = false }) => {
  const source = normalizeCalloutSyntax(content || '');
  const markerClass = `markdown-code-copy-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  if (!source.trim()) return null;

  return (
    <div className={`markdown-viewer${compact ? ' markdown-viewer--compact' : ''}${className ? ` ${className}` : ''}`}>
      <ReactMarkdown
        remarkPlugins={[remarkFrontmatter, remarkGfm, remarkMath, remarkDirective, extractHeadingIds, renderCallouts, markMarkdownCodeBlocks(markerClass)]}
        rehypePlugins={[rehypeRaw, rehypeSlug, [rehypeSanitize, markdownSchema], repairFragmentTargets, rehypeKatex, [rehypeHighlight, { languages: codeLanguages, plainText: ['mermaid'] }]]}
        components={createComponents(markerClass)}
        urlTransform={safeUrlTransform}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
};
