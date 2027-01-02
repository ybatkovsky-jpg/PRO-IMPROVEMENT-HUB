import Link from "next/link";

const stages = [
  { number: "01", title: "Зафиксировать", description: "Собрать замечания, идеи и наблюдения без потери исходного контекста." },
  { number: "02", title: "Сформулировать", description: "Преобразовать наблюдение в проверяемое требование с критериями приёмки." },
  { number: "03", title: "Реализовать", description: "Разделить работу на задачи, назначить исполнителей и контролировать изменения." },
  { number: "04", title: "Проверить", description: "Собрать доказательства, провести независимую проверку и принять результат." },
];

export default function HomePage() {
  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="PRO Improvement Hub">
          <span className="brand-mark">P</span>
          <span>PRO <b>IMPROVEMENT HUB</b></span>
        </Link>
        <Link className="environment" href="/login">Войти →</Link>
      </header>

      <section className="hero">
        <p className="eyebrow">PRODUCT IMPROVEMENT CONTROL PLANE</p>
        <h1>Улучшения должны<br /><span>доводиться до результата.</span></h1>
        <p className="intro">
          Единое пространство для сбора замечаний, проектирования изменений,
          управления исполнением и подтверждения качества — независимо от продукта.
        </p>
        <div className="hero-meta">
          <span className="status-dot" /> Технический каркас создаётся
          <span className="meta-divider">/</span>
          <span>SP-01 · Application foundation</span>
        </div>
      </section>

      <section className="section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">UNIVERSAL WORKFLOW</p>
            <h2>Единый цикл улучшений</h2>
          </div>
          <span className="section-index">01 — 04</span>
        </div>
        <div className="stage-grid">
          {stages.map((stage) => (
            <article className="stage-card" key={stage.number}>
              <span className="stage-number">{stage.number}</span>
              <h3>{stage.title}</h3>
              <p>{stage.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="foundation">
        <div>
          <p className="eyebrow">CURRENT FOUNDATION</p>
          <h2>Сначала надёжный процесс.<br />Затем автоматизация.</h2>
        </div>
        <p>
          На первом этапе проверяются структура приложения, конфигурация,
          наблюдаемость и автоматическая сборка. Работа с данными, пользователями
          и ИИ-агентами подключается отдельными проверяемыми этапами.
        </p>
      </section>

      <footer>
        <span>PRO IMPROVEMENT HUB</span>
        <span>CONTROL · TRACEABILITY · EVIDENCE</span>
      </footer>
    </main>
  );
}
