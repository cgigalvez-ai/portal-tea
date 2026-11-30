import { Link } from 'react-router';
import { ArrowDown, ArrowRight, ArrowUpRight, ClipboardCheck, Ruler, Wrench } from 'lucide-react';
import { domains } from '../config/portal';
import { SectionHeading } from '../shared/ui/SectionHeading';
import industrialImage from '../assets/images/industrial-height.jpg';
import equipmentImage from '../assets/images/fall-protection-equipment.jpg';
import '../styles/home.css';

export function HomePage() {
  return (
    <div className="editorial-home">
      <section className="editorial-hero" aria-labelledby="hero-title">
        <div className="hero-editorial-copy">
          <span className="eyebrow">
            <span className="red-rule" /> SEGURIDAD INDUSTRIAL / PORTAL TEA
          </span>
          <h1 id="hero-title">
            <span>Portal Técnico de</span>Trabajos
            <br />
            en Altura<span className="title-period">.</span>
          </h1>
          <p>
            Herramientas, conocimiento, evaluaciones y recursos técnicos para la prevención de
            caídas y la gestión segura de trabajos en altura.
          </p>
          <div className="hero-actions">
            <Link className="button primary" to="/herramientas">
              Explorar herramientas
              <ArrowUpRight size={18} aria-hidden="true" />
            </Link>
            <Link className="hero-library" to="/biblioteca">
              Biblioteca técnica
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
          <a className="section-jump" href="#areas-tecnicas">
            <span>
              <ArrowDown size={16} aria-hidden="true" />
            </span>
            EXPLORAR EL PORTAL
          </a>
        </div>
        <figure className="hero-industrial-figure">
          <div className="hero-image-frame">
            <img
              src={industrialImage}
              width="1536"
              height="1024"
              fetchPriority="high"
              alt="Visual generado de un técnico con arnés en una plataforma industrial protegida."
            />
            <span className="image-corner" aria-hidden="true" />
          </div>
          <figcaption>
            <span>TRABAJO EN ALTURA / ENTORNO INDUSTRIAL</span>
            <span>VISUAL CONCEPTUAL · IA</span>
          </figcaption>
          <div className="hero-image-label" aria-hidden="true">
            <span>TEA</span>
            <span>
              PREVENCIÓN
              <br />
              DE CAÍDAS
            </span>
          </div>
        </figure>
      </section>
      <div className="editorial-index" aria-label="Índice de áreas">
        <span>UN PORTAL. CUATRO ÁREAS TÉCNICAS.</span>
        {domains
          .filter((d) => d.group === 'TÉCNICA')
          .map((d, i) => (
            <Link to={d.path} key={d.path}>
              <span>0{i + 1}</span>
              {d.name}
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          ))}
      </div>
      <section
        id="areas-tecnicas"
        className="editorial-section technical-editorial"
        aria-label="Áreas técnicas"
      >
        <div className="editorial-section-head">
          <SectionHeading eyebrow="01 / ÁREAS TÉCNICAS" title="Criterio técnico para cada etapa." />
          <p>Accede a los espacios de consulta, evaluación y protección contra caídas.</p>
        </div>
        <div className="technical-mosaic">
          <Link to="/herramientas" className="tool-feature editorial-tile">
            <span className="tile-index">
              01 / HERRAMIENTAS
              <Wrench size={22} aria-hidden="true" />
            </span>
            <div className="tool-visual" aria-hidden="true">
              <svg viewBox="0 0 420 200" fill="none">
                <path
                  className="diagram-grid"
                  d="M20 30H400M20 70H400M20 110H400M20 150H400M60 10V190M120 10V190M180 10V190M240 10V190M300 10V190M360 10V190"
                />
                <path
                  className="diagram-line"
                  d="M100 150V50L210 20L320 60V160M100 50L210 90L320 60M210 90V185M100 150L210 185L320 160M100 50L210 185M210 90L320 160"
                />
                <path className="diagram-red" d="M210 90V135M175 90H245M180 135H240" />
                <circle className="diagram-red" cx="210" cy="90" r="7" />
                <path className="diagram-dashed" d="M350 60V160M340 60H360M340 160H360" />
              </svg>
              <span>ANÁLISIS / PLANIFICACIÓN / CONTROL</span>
            </div>
            <div className="tile-copy">
              <h3>Herramientas técnicas</h3>
              <p>FallClear y soluciones de apoyo para el análisis de trabajos en altura.</p>
              <span className="tile-action">
                Explorar herramientas
                <ArrowUpRight size={21} aria-hidden="true" />
              </span>
            </div>
          </Link>
          <div className="technical-middle">
            <Link to="/evaluaciones" className="editorial-tile compact-tile">
              <span className="tile-index">
                02 / EVALUACIONES
                <ClipboardCheck size={22} aria-hidden="true" />
              </span>
              <h3>
                Evaluar. <br />
                Verificar. Mejorar.
              </h3>
              <p>Inspecciones, auditorías y verificaciones técnicas.</p>
              <span className="tile-action">
                Ver evaluaciones
                <ArrowUpRight size={21} aria-hidden="true" />
              </span>
            </Link>
            <Link to="/calculos" className="editorial-tile calculation-tile">
              <span className="tile-index">
                03 / CÁLCULOS
                <Ruler size={22} aria-hidden="true" />
              </span>
              <h3>
                Precisión en <br />
                la planificación.
              </h3>
              <p>Claridad requerida y sistemas de detención de caídas.</p>
              <span className="tile-action">
                Ver cálculos
                <ArrowUpRight size={21} aria-hidden="true" />
              </span>
            </Link>
          </div>
          <Link to="/equipos" className="equipment-feature editorial-tile">
            <span className="tile-index">
              04 / EQUIPOS
              <ArrowUpRight size={21} aria-hidden="true" />
            </span>
            <img
              src={equipmentImage}
              width="1536"
              height="1024"
              loading="lazy"
              alt="Composición generada de arnés y equipos de protección contra caídas, sin marca."
            />
            <div className="tile-copy">
              <span className="equipment-category">PROTECCIÓN CONTRA CAÍDAS</span>
              <h3>
                Conoce el equipo.
                <br />
                Comprende el sistema.
              </h3>
              <p>Arneses, SRL/SRD, conectores y líneas de vida.</p>
              <span className="tile-action">
                Explorar equipos
                <ArrowUpRight size={21} aria-hidden="true" />
              </span>
            </div>
          </Link>
        </div>
      </section>
      <section className="fallclear-section" aria-labelledby="fallclear-title">
        <div className="fallclear-copy">
          <span className="eyebrow">
            <span className="red-rule" /> HERRAMIENTA TÉCNICA
          </span>
          <div className="fallclear-title-row">
            <h2 id="fallclear-title">
              FallClear<span>.</span>
            </h2>
            <span className="availability-label">Próximamente</span>
          </div>
          <p className="fallclear-lead">
            El espacio importa.
            <br />
            El análisis también.
          </p>
          <p>
            Un espacio dedicado al análisis de claridad requerida en sistemas de detención de
            caídas.
          </p>
          <Link className="button light-button" to="/herramientas">
            Conocer el área de herramientas
            <ArrowUpRight size={18} aria-hidden="true" />
          </Link>
        </div>
        <div className="fallclear-diagram" aria-hidden="true">
          <div className="diagram-topline">
            <span>CLARIDAD REQUERIDA</span>
            <span>ESQUEMA CONCEPTUAL</span>
          </div>
          <svg viewBox="0 0 440 290" fill="none">
            <path className="diagram-dim" d="M55 35H390M55 255H390M90 35V255M340 35V255" />
            <path className="diagram-dashed" d="M55 105H390M55 175H390" />
            <path
              className="diagram-light"
              d="M165 35H245M205 35V72M197 72H213V107H197ZM205 107V133M185 135H225M205 135V180M205 180L183 221M205 180L227 221M186 139L169 168M224 139L241 168"
            />
            <circle className="diagram-light" cx="205" cy="122" r="11" />
            <path
              className="diagram-red"
              d="M300 45V245M293 52L300 45L307 52M293 238L300 245L307 238"
            />
            <path className="diagram-light" d="M60 255H350" />
          </svg>
          <span className="diagram-note">SIN ESCALA · SIN VALORES DE CÁLCULO</span>
        </div>
      </section>
      <section
        id="conocimiento"
        className="editorial-section knowledge-editorial"
        aria-label="Conocimiento"
      >
        <div className="knowledge-editorial-intro">
          <SectionHeading
            eyebrow="02 / CENTRO DE CONOCIMIENTO"
            title="Documentación para el trabajo técnico."
          />
          <p>Normativa, procedimientos y materiales de consulta organizados en un solo lugar.</p>
          <div className="knowledge-stamp" aria-hidden="true">
            <span>TEA</span>
            <span>
              BIBLIOTECA
              <br />
              RECURSOS
              <br />
              CONTENIDOS
            </span>
          </div>
        </div>
        <div className="knowledge-editorial-list">
          {domains
            .filter((d) => d.group === 'CONOCIMIENTO')
            .map((d, i) => (
              <Link to={d.path} key={d.path}>
                <span className="resource-number">0{i + 1}</span>
                <div>
                  <span className="resource-label">
                    {['DOCUMENTACIÓN', 'MATERIAL DE APOYO', 'FORMACIÓN'][i]}
                  </span>
                  <h3>{d.name}</h3>
                  <p>{d.summary}</p>
                </div>
                <ArrowUpRight size={23} aria-hidden="true" />
              </Link>
            ))}
        </div>
      </section>
      <div className="editorial-closing">
        <span className="red-rule" />
        <span>PORTAL TEA</span>
        <p>Portal Técnico de Trabajos en Altura</p>
        <a href="#main">
          Volver arriba
          <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
