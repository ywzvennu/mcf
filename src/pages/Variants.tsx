/**
 * Variant catalog / browser page.
 *
 * Lists every variant the server exposes (`GET /variants`, ~116 entries) as a
 * searchable, grouped grid of cards. Each card shows the display name, id,
 * board size and a drops badge, plus a static mini preview of the starting
 * position rendered with the shared {@link Board} (read-only: no legal moves,
 * a no-op move handler, `interactive={false}`).
 *
 * Grouping: we group by a DERIVABLE geometry proxy — hand/drop variants, the
 * standard 8×8 board, and large / irregular boards — sorting cards
 * alphabetically within each group. (The `family` taxonomy from mcr#611 now
 * drives the piece-set glyphs each preview renders, but grouping stays on the
 * geometry proxy so board-shape buckets remain stable across families.)
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getVariants } from '../api/client'
import type { VariantDto } from '../api/types'
import { Board } from '../components/Board'
import './Variants.css'

const noop = () => {}

interface VariantGroup {
  key: string
  title: string
  variants: VariantDto[]
}

/** A coarse, geometry-derived bucket standing in for the (still null) family. */
function groupKey(v: VariantDto): 'hand' | 'standard' | 'large' {
  if (v.has_hand) return 'hand'
  if (v.board_width === 8 && v.board_height === 8) return 'standard'
  return 'large'
}

const GROUP_ORDER: { key: VariantGroup['key']; title: string }[] = [
  { key: 'standard', title: 'Standard board (8×8)' },
  { key: 'large', title: 'Large & irregular boards' },
  { key: 'hand', title: 'Hand & drop variants' },
]

function groupVariants(variants: VariantDto[]): VariantGroup[] {
  const buckets = new Map<string, VariantDto[]>()
  for (const v of variants) {
    const key = groupKey(v)
    const bucket = buckets.get(key) ?? []
    bucket.push(v)
    buckets.set(key, bucket)
  }
  return GROUP_ORDER.map(({ key, title }) => ({
    key,
    title,
    variants: (buckets.get(key) ?? []).sort((a, b) => a.display_name.localeCompare(b.display_name)),
  })).filter((g) => g.variants.length > 0)
}

function VariantCard({ variant }: { variant: VariantDto }) {
  return (
    <li className="variants__card" data-testid={`variant-card-${variant.id}`}>
      <div className="variants__preview" aria-hidden="true">
        {variant.start_fen ? (
          <Board
            fen={variant.start_fen}
            orientation="white"
            legalMoves={[]}
            onMove={noop}
            interactive={false}
            family={variant.family}
          />
        ) : (
          <div className="variants__preview-empty">No preview</div>
        )}
      </div>

      <div className="variants__card-body">
        <h3 className="variants__card-name">{variant.display_name}</h3>
        <p className="variants__card-id">{variant.id}</p>
        <div className="variants__badges">
          <span className="variants__badge" data-testid={`variant-size-${variant.id}`}>
            {variant.board_width}×{variant.board_height}
          </span>
          {variant.has_hand && (
            <span
              className="variants__badge variants__badge--hand"
              data-testid={`variant-hand-${variant.id}`}
            >
              Drops
            </span>
          )}
        </div>
        <Link
          className="variants__card-link"
          to={`/leaderboard?variant=${encodeURIComponent(variant.id)}`}
        >
          Leaderboard →
        </Link>
      </div>
    </li>
  )
}

export default function Variants() {
  const { data, isLoading, isError } = useQuery({ queryKey: ['variants'], queryFn: getVariants })
  const [search, setSearch] = useState('')

  const allVariants = useMemo(() => data?.variants ?? [], [data])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return allVariants
    return allVariants.filter(
      (v) => v.display_name.toLowerCase().includes(q) || v.id.toLowerCase().includes(q),
    )
  }, [allVariants, search])

  const groups = useMemo(() => groupVariants(filtered), [filtered])

  return (
    <section className="variants">
      <header className="variants__header">
        <h1>Variants</h1>
        <p className="variants__intro">
          Browse every variant the server supports. Each card previews the starting position.
        </p>
      </header>

      <label className="variants__search">
        <span className="variants__search-label">Search variants</span>
        <input
          type="search"
          placeholder="Search by name or id…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          data-testid="variant-search"
        />
      </label>

      {isLoading && <p>Loading variants…</p>}
      {isError && <p role="alert">Could not load variants.</p>}

      {data && (
        <p className="variants__count" data-testid="variant-count">
          {filtered.length} of {allVariants.length} variants
        </p>
      )}

      {data && groups.length === 0 && (
        <p data-testid="variants-empty">No variants match “{search}”.</p>
      )}

      {groups.map((group) => (
        <div key={group.key} className="variants__group" data-testid={`variant-group-${group.key}`}>
          <h2 className="variants__group-title">{group.title}</h2>
          <ul className="variants__grid">
            {group.variants.map((variant) => (
              <VariantCard key={variant.id} variant={variant} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
