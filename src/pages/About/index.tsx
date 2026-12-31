import { useRef } from 'react';
import { PageLayout } from '@/components/layout/PageLayout';
import { ArrowLink } from '@/components/ui/ArrowLink';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { useCascade } from '@/motion/useCascade';
import { useLineReveal } from '@/motion/useLineReveal';
import { AboutPhoto } from './AboutPhoto';
import { VideoPlayer } from './VideoPlayer';
import { VIDEO } from './video';
import './About.css';

const PILLARS = [
  {
    name: 'Música',
    text: 'Circuitos de exportação cultural, indústria fonográfica e diplomacia através do som.',
  },
  {
    name: 'Moda',
    text: 'Estética, identidade nacional e capital simbólico no sistema-mundo da moda.',
  },
  {
    name: 'Cinema',
    text: 'Narrativas hegemônicas, financiamento estatal e disputas pelo imaginário global.',
  },
  {
    name: 'Literatura',
    text: 'Cânones, tradução e o mercado editorial como mediadores de poder.',
  },
  {
    name: 'Cultura Digital',
    text: 'Plataformas, algoritmos e a economia da atenção como novas fronteiras de influência.',
  },
];

const STEPS = [
  {
    name: 'Pesquisa',
    text: 'Fontes acadêmicas, documentos, dados e vozes especializadas.',
  },
  {
    name: 'Conexão',
    text: 'Relações entre o fenômeno cultural e estruturas de poder.',
  },
  {
    name: 'Clareza',
    text: 'Análises profundas sem abrir mão de uma leitura envolvente.',
  },
];

const AI_CAPTION = 'Ilustração gerada por IA';

/** O número é enfeite: a ordem já está na lista e nos títulos. */
const Index = ({ i }: { i: number }) => (
  <span className="about-index" aria-hidden="true">
    0{i + 1}
  </span>
);

/**
 * "Sobre", página dedicada (rota /sobre), com as seis seções do protótipo
 * aprovado (F5). O texto curto da janela "Sobre" das telas de acesso é
 * outro: `AboutContent`.
 */
export function About() {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useLineReveal(titleRef, 'sobre', { duration: 0.9, stagger: 0.1 });
  const cascadeRef = useCascade<HTMLElement>({
    items: (page) => [
      ...page.querySelectorAll<HTMLElement>('[data-cascade] > *'),
    ],
  });

  return (
    <PageLayout>
      <article ref={cascadeRef}>
        <section className="about-hero container" data-cascade>
          <div>
            <p className="about-eyebrow">Sobre o projeto</p>
            <h1 ref={titleRef} className="about-hero__title">
              Cultura pop como <em>arena geopolítica.</em>
            </h1>
            <p className="about-hero__lede">
              O Interpop é um projeto editorial independente que investiga como
              filmes, músicas, livros, tendências e plataformas ajudam a
              construir poder no cenário internacional.
            </p>
            <ArrowLink to="#por-que-existimos" direction="forward">
              Entenda o projeto
            </ArrowLink>
          </div>
          <figure className="about-hero__photo">
            <AboutPhoto
              name="about-editorial"
              alt="Mesa de pesquisa com jornais, livros, discos, fotografias e mapa"
              // No celular a foto ocupa 495px. Pedir 400px faz a tela 2x baixar
              // o arquivo de 800px, metade do peso: é ela que define o LCP.
              sizes="(max-width: 560px) 400px, (max-width: 900px) max(100vw - 48px, 705px), 780px"
              priority
            />
            <figcaption>{AI_CAPTION}</figcaption>
          </figure>
        </section>

        <section
          id="por-que-existimos"
          className="about-story container"
          data-cascade
        >
          <div>
            <p className="about-eyebrow">Por que existimos</p>
            <h2 className="about-title">
              O entretenimento nunca é <em>apenas</em> entretenimento.
            </h2>
          </div>
          <div className="about-story__text">
            <p className="about-story__lead">
              A cultura atravessa fronteiras antes mesmo que a política oficial
              chegue até elas. Uma canção, uma série ou uma estética podem criar
              familiaridade, desejo e identificação — elementos centrais para
              qualquer projeto de influência.
            </p>
            <p>
              O Interpop nasceu para investigar essas conexões. Partimos da
              cultura pop e das dinâmicas midiáticas para analisar como
              diferentes atores exercem influência política de forma indireta no
              sistema internacional.
            </p>
            <p>
              Nossa missão é dar ferramentas para que o leitor decodifique o que
              consome diariamente. Por trás de uma série de streaming, de uma
              onda musical ou de uma tendência viral, há decisões de Estado,
              interesses econômicos, disputas narrativas e comunidades que
              também transformam essas mensagens.
            </p>
            <blockquote>
              “Se o poder também opera pelo desejo e pela imaginação, a cultura
              pop é um dos lugares mais importantes para observá-&#x2060;lo.”
            </blockquote>
          </div>
        </section>

        <section className="about-pillars">
          <div className="container">
            <div className="about-pillars__header" data-cascade>
              <div>
                <p className="about-eyebrow">O que investigamos</p>
                <h2 className="about-title">Nossos pilares editoriais</h2>
              </div>
              <p>
                Áreas que parecem distintas, mas se encontram na mesma pergunta:
                quem tem o poder de contar as histórias que circulam pelo mundo?
              </p>
            </div>
            <div className="about-pillars__grid" data-cascade>
              {PILLARS.map(({ name, text }, i) => (
                <article key={name}>
                  <Index i={i} />
                  <h3>{name}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="about-video container" data-cascade>
          <div>
            <p className="about-eyebrow">Vídeo</p>
            <h2 className="about-title">Para entender soft power</h2>
            <p className="about-video__text">
              Entenda como o conceito de <em>soft power</em> ajuda a explicar a
              influência que circula por telas, palcos, páginas e plataformas.
            </p>
            <p className="about-video__credit">
              “<span lang={VIDEO.lang}>{VIDEO.title}</span>”, do canal{' '}
              <a
                href={VIDEO.channelUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${VIDEO.channel} (abre em outra aba)`}
              >
                {VIDEO.channel}
              </a>{' '}
              no YouTube.
            </p>
          </div>
          <VideoPlayer />
        </section>

        <section className="about-method">
          <div className="about-method__inner container" data-cascade>
            <figure className="about-method__photo">
              <AboutPhoto
                name="kpop-soft-power"
                alt="Público diante de um palco iluminado em tons de azul e rosa"
                sizes="(max-width: 560px) 555px, (max-width: 900px) max(100vw - 48px, 885px), 885px"
              />
              <figcaption>{AI_CAPTION}</figcaption>
            </figure>
            <div>
              <p className="about-eyebrow">Como trabalhamos</p>
              <h2 className="about-title">
                Rigor acadêmico, linguagem acessível.
              </h2>
              <p className="about-method__text">
                Cada pauta nasce de uma pergunta relevante e é construída para
                conectar acontecimentos culturais a seus contextos históricos,
                políticos e econômicos.
              </p>
              <ol>
                {STEPS.map(({ name, text }, i) => (
                  <li key={name}>
                    <Index i={i} />
                    <div>
                      <strong>{name}</strong>
                      <p>{text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section className="about-cta container" data-cascade>
          <p className="about-eyebrow">Faça parte</p>
          <h2 className="about-title">Ajude a ampliar essa conversa.</h2>
          <p className="about-cta__text">
            Leia, compartilhe ou envie uma pauta.
          </p>
          <div className="about-cta__actions">
            {/* Sem convite da newsletter: a faixa dela vem logo abaixo.
                O Link do React Router entrega `mailto:` como um <a> comum. */}
            <ButtonLink
              to="mailto:interpop.cc@gmail.com?subject=Contato"
              variant="outline"
              size="lg"
              fill
            >
              Falar com a redação
            </ButtonLink>
          </div>
        </section>
      </article>
    </PageLayout>
  );
}
