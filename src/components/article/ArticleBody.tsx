import { useId, useMemo, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { VideoEmbed } from '@/components/ui/VideoEmbed';
import {
  inlineText,
  parseArticleBody,
  videoPlayerUrl,
  type Block,
  type Inline,
} from '@/utils/articleBody';
import '@/styles/article-body.css';

/** Foto da biblioteca da matéria (ADR-062). */
export interface BodyPhoto {
  name: string;
  url: string;
  /** Em px. A que ainda não foi salva não tem. */
  width?: number;
  height?: number;
}

const NO_PHOTOS: BodyPhoto[] = [];

interface ArticleBodyProps {
  body: string;
  /**
   * Prévia do editor: marca os trechos com erro, e os links abrem em outra aba
   * para não tirar a pessoa do formulário.
   */
  preview?: boolean;
  /** Os únicos endereços que `\artigo` aceita. Sem eles, só o formato vale. */
  articles?: Iterable<string>;
  /** A biblioteca da matéria: é dela que `\image` tira a foto. */
  photos?: BodyPhoto[];
}

const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' };

/**
 * O corpo da matéria (ADR-061), igual na página e na prévia do editor. Vai
 * dentro de um `.article-body`. Tudo sai como elemento do React: o que a pessoa
 * digita nunca vira HTML.
 */
export function ArticleBody({
  body,
  preview = false,
  articles,
  photos = NO_PHOTOS,
}: ArticleBodyProps) {
  const { blocks } = useMemo(
    () =>
      parseArticleBody(
        body,
        articles,
        photos.map(({ name }) => name),
      ),
    [body, articles, photos],
  );
  return blocks.map((block, index) => (
    <ArticleBlock
      key={index}
      block={block}
      first={index === 0}
      preview={preview}
      photos={photos}
    />
  ));
}

function ArticleBlock({
  block,
  first,
  preview,
  photos,
}: {
  block: Block;
  first: boolean;
  preview: boolean;
  photos: BodyPhoto[];
}) {
  const inline = (nodes: Inline[], dropcap = false) =>
    renderInline(nodes, preview, dropcap);

  switch (block.type) {
    case 'section':
      return (
        <h2 className="article-section-title">{inline(block.children)}</h2>
      );
    case 'subsection':
      return <h3>{inline(block.children)}</h3>;
    case 'paragraph':
      return <p>{inline(block.children, first)}</p>;
    case 'quote':
      return (
        <blockquote className="article-quote">
          {block.paragraphs.map((nodes, index) => (
            <p key={index}>{inline(nodes)}</p>
          ))}
          {block.cite.length > 0 && <cite>— {inline(block.cite)}</cite>}
        </blockquote>
      );
    case 'video':
      return <ArticleVideo block={block} caption={inline(block.caption)} />;
    case 'photo':
      return (
        <ArticlePhoto
          photo={photos.find(({ name }) => name === block.name)!}
          alt={inlineText(block.caption).trim()}
          caption={inline(block.caption)}
        />
      );
    case 'error':
      return <p>{renderError(block.text, preview)}</p>;
  }
}

function ArticleVideo({
  block,
  caption,
}: {
  block: Extract<Block, { type: 'video' }>;
  caption: ReactNode;
}) {
  const captionId = useId();
  const src = videoPlayerUrl(block.video);
  const source = `Vídeo do ${block.video.provider}`;
  const text = inlineText(block.caption).trim();
  return (
    <figure className="article-video">
      <VideoEmbed
        // Outro vídeo no mesmo lugar volta à capa: o clique valeu para este.
        key={src}
        src={src}
        title={text ? `${source}: ${text}` : source}
        describedBy={text ? captionId : undefined}
      >
        <p className="article-video__source">{source}</p>
      </VideoEmbed>
      {text && <figcaption id={captionId}>{caption}</figcaption>}
    </figure>
  );
}

function ArticlePhoto({
  photo: { url, width, height },
  alt,
  caption,
}: {
  photo: BodyPhoto;
  alt: string;
  caption: ReactNode;
}) {
  const ratio = width && height ? width / height : undefined;
  return (
    <figure className="article-photo">
      <img
        src={url}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        style={ratio ? ({ '--ratio': ratio } as CSSProperties) : undefined}
      />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** `dropcap`: o primeiro texto perde a primeira letra para a capitular. */
function renderInline(
  nodes: Inline[],
  preview: boolean,
  dropcap = false,
): ReactNode[] {
  return nodes.map((node, index) => {
    const first = dropcap && index === 0;
    if (node.type === 'text') return first ? withDropcap(node.text) : node.text;
    if (node.type === 'error') {
      return <span key={index}>{renderError(node.text, preview)}</span>;
    }

    const children = renderInline(node.children, preview, first);
    if (node.type !== 'link') {
      const Tag = node.type === 'bold' ? 'strong' : 'em';
      return <Tag key={index}>{children}</Tag>;
    }
    if (node.name === 'href') {
      return (
        <a
          key={index}
          href={node.target}
          aria-label={`${inlineText(node.children)} (abre em outra aba)`}
          {...NEW_TAB}
        >
          {children}
        </a>
      );
    }
    const to =
      node.name === 'tag'
        ? `/noticias?categoria=${node.target}`
        : `/noticia/${node.target}`;
    return (
      <Link key={index} to={to} {...(preview && NEW_TAB)}>
        {children}
      </Link>
    );
  });
}

/** Pela letra inteira: `text[0]` partiria um emoji ao meio. */
function withDropcap(text: string): ReactNode {
  const match = /^\s*(\S)([\s\S]*)$/u.exec(text);
  if (!match) return text;
  return (
    <span key="dropcap">
      <span className="article-dropcap">{match[1]}</span>
      {match[2]}
    </span>
  );
}

/** Só a prévia marca o erro; na matéria, o trecho aparece como foi digitado. */
function renderError(text: string, preview: boolean): ReactNode {
  return preview ? <mark className="article-error">{text}</mark> : text;
}
