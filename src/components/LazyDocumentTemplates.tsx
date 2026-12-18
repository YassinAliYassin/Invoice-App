import React, { lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import type { DocumentTemplatesProps } from './DocumentTemplates';

const DocumentTemplates = lazy(() =>
  import('./DocumentTemplates').then((mod) => ({ default: mod.DocumentTemplates }))
);

function PreviewFallback() {
  return createPortal(
    <div className="safe-overlay fixed inset-0 z-[80] flex items-center justify-center bg-neutral-900/60 backdrop-blur-sm">
      <div className="rounded-2xl bg-white px-5 py-4 text-sm font-semibold text-slate-600 shadow-xl">
        Opening preview…
      </div>
    </div>,
    document.body
  );
}

/** PDF preview UI. The heavy PDF libraries load only when a file is exported. */
export const LazyDocumentTemplates: React.FC<DocumentTemplatesProps> = (props) => (
  <Suspense fallback={<PreviewFallback />}>
    <DocumentTemplates {...props} />
  </Suspense>
);
