/**
 * `<DocsHomePage />` — the documentation's overview, its home: what the engine is, how the docs are organized, a
 * quick-start snippet, and cards into the major sections.
 *
 * @packageDocumentation
 */

import { Link } from 'react-router';

import { useCurrentLocation } from '../compare/currentLocation.js';
import { howItWorksUrl } from '../compare/origins.js';
import { CodeBlock } from './CodeBlock.js';
import { ALGORITHM_DOCS } from './content/algorithmsContent.js';
import { DOCS_HOME_LEAD, DOCS_QUICK_START, DOCS_QUICK_START_INTRO } from './content/docsText.js';
import { RULE_DOCS } from './content/rulesContent.js';
import { useDocsPath } from './docsBasePath.js';

/**
 * The docs overview page.
 */
export const DocsHomePage = (): React.ReactElement => {
	const docsPath = useDocsPath();
	const currentLocation = useCurrentLocation();

	return (
		<div className="fe-doc">
			<p className="fe-doc-eyebrow">documentation</p>
			<h1 className="fe-doc-title">Filter EngineZ</h1>
			<p className="fe-doc-lead">{DOCS_HOME_LEAD}</p>

			<h2 className="fe-doc-h2">Quick start</h2>
			<p className="fe-doc-p">{DOCS_QUICK_START_INTRO}</p>
			<CodeBlock code={DOCS_QUICK_START} ariaLabel="Quick-start code" />

			<h2 className="fe-doc-h2">Explore the docs</h2>
			<div className="fe-doc-cards">
				<Link to={docsPath(`/rules/${RULE_DOCS[0]?.id ?? 'value'}`)} className="fe-doc-card">
					<span className="fe-doc-card__title">Filter rules</span>
					<span className="fe-doc-card__body">
						All {RULE_DOCS.length} rules — equality, ranges, sets, hierarchy, text, geo, membership, and Boolean
						composition — each with a simple and advanced explanation, real code, and an animated diagram.
					</span>
					<span className="fe-doc-card__go">Browse the rule catalog →</span>
				</Link>
				<Link to={docsPath(`/algorithms/${ALGORITHM_DOCS[0]?.id ?? 'roaring-bitmaps'}`)} className="fe-doc-card">
					<span className="fe-doc-card__title">Algorithms</span>
					<span className="fe-doc-card__body">
						The {ALGORITHM_DOCS.length} data structures behind the speed — Roaring bitmaps, the exclusion graph,
						memoized simulation, R-tree, plus suggestions, similarity, membership, and text search.
					</span>
					<span className="fe-doc-card__go">See how it&apos;s fast →</span>
				</Link>
				<Link to={docsPath('/playground')} className="fe-doc-card">
					<span className="fe-doc-card__title">Playground</span>
					<span className="fe-doc-card__body">
						Edit a JSON <code>FilterEngineConfig</code> against a real dataset and run the engine live in your
						browser — the same config that runs server-side via the Node <code>POST /filter</code> endpoint.
					</span>
					<span className="fe-doc-card__go">Try it live →</span>
				</Link>
				<Link to={docsPath('/api')} className="fe-doc-card">
					<span className="fe-doc-card__title">API reference</span>
					<span className="fe-doc-card__body">
						The public surface — <code>createFilterEngine</code>, the rule factories, the config layer, and the
						reactive bindings — grouped with signatures.
					</span>
					<span className="fe-doc-card__go">Read the reference →</span>
				</Link>
			</div>

			<h2 className="fe-doc-h2">See it running</h2>
			<p className="fe-doc-p">
				Prefer to watch it work first? The <a href={howItWorksUrl(currentLocation)}>how-the-engine-works page</a> animates the
				algorithms and lets you benchmark the acceleration stack live, and the dataset demos (
				<Link to="/wine">wine</Link>, <Link to="/books">books</Link>, <Link to="/real-estate">real estate</Link>)
				exercise the whole catalog against real corpora.
			</p>
		</div>
	);
};
