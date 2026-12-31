/**
 * AboutContent: texto curto do projeto (manifesto, pilares e contato), na
 * janela "Sobre" das telas de acesso. A página /sobre tem o texto dela, em
 * `index.tsx`.
 *
 * Sem título principal: a janela já traz o dela em h2, e as seções vêm em h3.
 */
import { Link } from 'react-router-dom';
import { ArrowLink } from '@/components/ui/ArrowLink';
import './AboutContent.css';

interface AboutContentProps {
  /** Fecha a janela antes de "Assinar newsletter" mudar de página. */
  onNavigate?: () => void;
}

export function AboutContent({ onNavigate }: AboutContentProps) {
  return (
    <div className="about-content">
      <p className="about-content__lede">
        O Interpop é um projeto independente que busca analisar criticamente o
        Soft Power e seu papel na manutenção da hegemonia global.
      </p>

      <section className="about-content__section">
        <h3>Por que existimos</h3>
        <p>
          A partir da cultura pop e das dinâmicas midiáticas, o projeto
          investiga como determinados Atores exercem influência política de
          forma indireta no sistema internacional. Música, moda, cinema,
          literatura e cultura digital não são apenas entretenimento — são
          instrumentos de projeção de poder.
        </p>
        <p>
          Nossa missão é dar ferramentas analíticas para que o leitor
          decodifique o que consome diariamente: por trás de uma série de
          streaming, de uma onda musical ou de uma tendência viral, há decisões
          de Estado, interesses econômicos e disputas narrativas.
        </p>
      </section>

      <section className="about-content__section">
        <h3>Pilares editoriais</h3>
        <ul className="about-content__pillars">
          <li>
            <strong>Música</strong> — circuitos de exportação cultural,
            indústria fonográfica como instrumento diplomático.
          </li>
          <li>
            <strong>Moda</strong> — estética, identidade nacional e capital
            simbólico no sistema-mundo da moda.
          </li>
          <li>
            <strong>Cinema</strong> — narrativas hegemônicas, financiamento
            estatal e disputa pelo imaginário global.
          </li>
          <li>
            <strong>Literatura</strong> — cânones, tradução e o mercado
            editorial como mediador de poder.
          </li>
          <li>
            <strong>Cultura Digital</strong> — plataformas, algoritmos e a
            economia da atenção como nova fronteira do Soft Power.
          </li>
        </ul>
      </section>

      <section className="about-content__section">
        <h3>Como contribuir</h3>
        <p>
          Receba nossas análises por e-mail e ajude o projeto a crescer. Toda
          publicação é resultado de pesquisa independente — apoio do leitor é o
          que sustenta o trabalho.
        </p>
        <div className="about-content__cta">
          {/* Link estilizado como botão (NÃO <Button><Link>): button>a é HTML
              inválido e fazia a área de padding do botão virar zona morta —
              só o texto do <a> navegava, exigindo cliques repetidos. */}
          <Link
            to="/newsletter"
            onClick={onNavigate}
            className="btn btn--primary btn--lg"
          >
            Assinar newsletter
          </Link>
          <ArrowLink
            href="mailto:interpop.cc@gmail.com?subject=Contato"
            direction="forward"
          >
            Falar com a redação
          </ArrowLink>
        </div>
      </section>
    </div>
  );
}
