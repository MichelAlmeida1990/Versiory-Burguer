/**
 * Skeleton fiel ao layout do cardápio (A3): mesma geometria dos cards
 * reais (linha horizontal no mobile, grade no desktop) para não haver
 * salto de layout quando os produtos chegam.
 */
export function MenuSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Carregando cardápio" className="pt-2">
      {/* Chips de categoria */}
      <div className="flex gap-2 overflow-hidden mb-5">
        {[88, 104, 76, 96, 84].map((w, i) => (
          <div key={i} className="skeleton h-11 rounded-full flex-shrink-0" style={{ width: w }} />
        ))}
      </div>
      <div className="flex flex-col md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden"
          >
            {/* Mobile: linha horizontal igual ao ProductCard */}
            <div className="md:hidden flex gap-3 p-3">
              <div className="skeleton w-28 h-28 rounded-lg flex-shrink-0" />
              <div className="flex-1 py-1 space-y-2">
                <div className="skeleton h-4 rounded w-3/4" />
                <div className="skeleton h-3 rounded w-full" />
                <div className="skeleton h-3 rounded w-2/3" />
                <div className="skeleton h-6 rounded w-1/3 mt-3" />
              </div>
            </div>
            {/* Desktop: card vertical */}
            <div className="hidden md:block">
              <div className="skeleton w-full h-48" />
              <div className="p-4 space-y-2">
                <div className="skeleton h-5 rounded w-2/3" />
                <div className="skeleton h-3 rounded w-full" />
                <div className="skeleton h-3 rounded w-1/2" />
                <div className="skeleton h-11 rounded-lg w-full mt-3" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
