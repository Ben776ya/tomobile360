'use client'

import { useState, useEffect } from 'react'
import { Search, Car, Truck } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { formatPrice } from '@/lib/utils'
import { HeroSlider, type HeroSlide } from '@/components/home/HeroSlider'
import { PRICE_RANGES } from '@/components/vehicles/VehicleFilters'
import type { LiveSlot } from '@/lib/campaigns/select'

// Hero background slideshow. Images live in public/hero/ (WebP, ~2:1). See HeroSlider.tsx.
const HERO_IMAGES: HeroSlide[] = [
  { src: '/hero/et-reev.webp', alt: 'Exlantix ET REEV — SUV disponible au Maroc' },
  { src: '/hero/vx.webp', alt: 'Exeed VX — SUV disponible au Maroc' },
  { src: '/hero/rx.webp', alt: 'Exeed RX — SUV disponible au Maroc' },
  { src: '/hero/es.webp', alt: 'Exlantix ES — berline électrique disponible au Maroc' },
]

interface HeroSectionProps {
  brands: Array<{ id: string; name: string }>
  models?: Array<{ id: string; name: string; brand_id: string | null }>
  /** Live campaign on the `home-hero` placement: its visual becomes the slider's first slide. */
  campaign?: LiveSlot | null
}

// Same brackets as the catalogue's "Gamme de prix" filter.
const budgetRanges = [
  { value: '', label: 'BUDGET' },
  ...PRICE_RANGES.map((r) => ({
    value: r.max ? `${r.min ?? '0'}-${r.max}` : `${r.min}+`,
    label: r.label,
  })),
]

const vehicleTypes = [
  { id: 'Citadine', label: 'Citadine' },
  { id: 'Berline', label: 'Berline' },
  { id: 'SUV', label: 'SUV/4x4' },
  { id: 'Monospace', label: 'Monospace' },
  { id: 'Utilitaire', label: 'VUL' },
]

const fuelTypes = [
  { value: '', label: 'ÉNERGIE' },
  { value: 'Essence', label: 'Essence' },
  { value: 'Diesel', label: 'Diesel' },
  { value: 'Hybrid', label: 'Hybride' },
  { value: 'Electric', label: 'Électrique' },
]

const fiscalPowerOptions = [
  { value: '', label: 'PUISS. FISCALE' },
  { value: '4', label: '4 CV' },
  { value: '5', label: '5 CV' },
  { value: '6', label: '6 CV' },
  { value: '7', label: '7 CV' },
  { value: '8', label: '8 CV' },
  { value: '9', label: '9 CV' },
  { value: '10+', label: '10 CV+' },
]

const fiscalPowerToHP: Record<string, { min: number; max: number }> = {
  '4': { min: 0, max: 70 },
  '5': { min: 71, max: 90 },
  '6': { min: 91, max: 110 },
  '7': { min: 111, max: 130 },
  '8': { min: 131, max: 150 },
  '9': { min: 151, max: 180 },
  '10+': { min: 181, max: 99999 },
}

/**
 * Price bounds from the budget bracket, the price slider and the typed max.
 * Every source applies at once, so the highest min and the lowest max win.
 * Both the live result count and « Rechercher » use this, so the catalogue
 * opens on exactly the count shown. `max` is null when nothing caps the price.
 */
function priceBounds(budget: string, slider: number[], typedMax: string): { min: number; max: number | null } {
  const mins = [slider[0]]
  const maxes: number[] = []
  if (budget) {
    // "150000-250000", "0-150000" or "500000+"
    const [low, high] = budget.split('-')
    mins.push(parseInt(low))
    if (high) maxes.push(parseInt(high))
  }
  if (slider[1] < 1000000) maxes.push(slider[1])
  const typed = parseInt(typedMax)
  if (typed > 0) maxes.push(typed)
  return { min: Math.max(...mins), max: maxes.length > 0 ? Math.min(...maxes) : null }
}

const selectStyle = {
  backgroundImage: `url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%23ffffff' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e")`,
  backgroundPosition: 'right 0.5rem center',
  backgroundRepeat: 'no-repeat',
  backgroundSize: '1.25em 1.25em',
  paddingRight: '2rem',
}

export function HeroSection({ brands, campaign = null }: HeroSectionProps) {
  const router = useRouter()
  const [selectedType, setSelectedType] = useState('')
  const [selectedBrand, setSelectedBrand] = useState('')
  const [selectedBudget, setSelectedBudget] = useState('')
  const [selectedFuel, setSelectedFuel] = useState('')
  const [selectedFiscalPower, setSelectedFiscalPower] = useState('')
  const [priceRange, setPriceRange] = useState([0, 1000000])
  const [maxBudget, setMaxBudget] = useState('')
  const [resultCount, setResultCount] = useState<number | null>(null)

  // Fetch result count reactively
  useEffect(() => {
    const fetchCount = async () => {
      try {
        const supabase = createClient()

        const selectStr = selectedType ? '*, models!inner(*)' : '*'
        // Mirror /neuf: available rows only; a budget cap excludes "Prix sur demande" (0).
        let query = supabase.from('vehicles_new').select(selectStr, { count: 'exact', head: true }).eq('is_available', true)

        if (selectedBrand) query = query.eq('brand_id', selectedBrand)
        if (selectedFuel) query = query.eq('fuel_type', selectedFuel)
        if (selectedType) query = query.eq('models.category', selectedType)

        const price = priceBounds(selectedBudget, priceRange, maxBudget)
        if (price.min > 0) query = query.gte('price_min', price.min)
        if (price.max !== null) query = query.lte('price_min', price.max).gt('price_min', 0)

        if (selectedFiscalPower && fiscalPowerToHP[selectedFiscalPower]) {
          const hpRange = fiscalPowerToHP[selectedFiscalPower]
          query = query.gte('horsepower', hpRange.min)
          if (hpRange.max < 99999) query = query.lte('horsepower', hpRange.max)
        }

        const { count } = await query
        setResultCount(count)
      } catch {
        // Silently handle errors
      }
    }

    const timer = setTimeout(fetchCount, 300)
    return () => clearTimeout(timer)
  }, [selectedBrand, selectedType, selectedFuel, selectedBudget, selectedFiscalPower, priceRange, maxBudget])

  const handleSearch = () => {
    const params = new URLSearchParams()

    if (selectedBrand) params.set('brand', selectedBrand)
    if (selectedType) params.set('category', selectedType)
    if (selectedFuel) params.set('fuel', selectedFuel)

    // Same bounds as the live count.
    const price = priceBounds(selectedBudget, priceRange, maxBudget)
    if (price.min > 0) params.set('priceMin', String(price.min))
    if (price.max !== null) params.set('priceMax', String(price.max))

    if (selectedFiscalPower && fiscalPowerToHP[selectedFiscalPower]) {
      const hpRange = fiscalPowerToHP[selectedFiscalPower]
      params.set('hpMin', hpRange.min.toString())
      if (hpRange.max < 99999) params.set('hpMax', hpRange.max.toString())
    }

    router.push(`/neuf?${params.toString()}`)
  }

  const selectClassName = 'w-full px-2.5 py-2.5 bg-white/10 border border-white/20 rounded-xl text-sm text-white focus:border-secondary focus:ring-1 focus:ring-secondary/40 outline-none transition-all duration-200 appearance-none cursor-pointer placeholder-white/70'
  const sliderThumbClass = 'absolute w-full h-6 appearance-none bg-transparent cursor-pointer pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-secondary [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:shadow-md [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:hover:scale-110 [&::-webkit-slider-thumb]:transition-transform [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:appearance-none [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-secondary [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:shadow-md [&::-moz-range-thumb]:cursor-pointer'

  return (
    <section className="relative min-h-[55vh] sm:min-h-[60vh] flex items-center overflow-hidden">

      {/* Hero background slideshow */}
      <HeroSlider images={HERO_IMAGES} campaign={campaign} />

      {/* Dark blue gradient overlay — solid at left edge, fades quickly */}
      <div className="absolute inset-0 z-[1] bg-gradient-to-r from-[#010920] via-[#010920] via-[3%] to-transparent to-[15%] pointer-events-none" />

      {/* Content */}
      <div className="container mx-auto px-4 lg:px-8 relative z-10 py-6 lg:py-8">
        {/* Search panel — solid dark navy card anchored left */}
        <div className="w-full max-w-xl bg-[#010920]/95 rounded-2xl border border-white/10 px-4 py-6 sm:px-5 sm:py-7 lg:px-6 lg:py-8 lg:-ml-12">

          {/* Title */}
          <h2 className="font-display text-xl lg:text-2xl font-bold text-white leading-tight mb-3 text-center">
            Trouvez la voiture idéale
          </h2>

          {/* Vehicle Type Icons */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 mb-2.5">
            {vehicleTypes.map((type) => (
              <button
                key={type.id}
                type="button"
                onClick={() => setSelectedType(selectedType === type.id ? '' : type.id)}
                aria-pressed={selectedType === type.id}
                title={type.id === 'Utilitaire' ? 'Véhicule utilitaire léger' : undefined}
                className={`flex flex-col items-center justify-center min-h-[48px] py-2 px-1 rounded-lg transition-colors duration-200 border ${
                  selectedType === type.id
                    ? 'bg-secondary/20 text-white border-secondary/60'
                    : 'bg-white/5 text-white/85 border-white/10 hover:bg-white/15 hover:text-white hover:border-white/30'
                }`}
              >
                <div className="w-5 h-5 flex items-center justify-center">
                  {type.id === 'Utilitaire' ? (
                    <Truck className="w-4 h-4" />
                  ) : (
                    <Car className="w-4 h-4" />
                  )}
                </div>
                <span className="text-[10px] font-medium leading-tight mt-1">{type.label}</span>
              </button>
            ))}
          </div>

          {/* Filter Dropdowns */}
          <div className="grid grid-cols-2 gap-1.5 mb-2">
            <select
              value={selectedBrand}
              onChange={(e) => setSelectedBrand(e.target.value)}
              className={selectClassName}
              style={selectStyle}
            >
              <option value="" className="bg-gray-900 text-white">MARQUE</option>
              {brands.map((brand) => (
                <option key={brand.id} value={brand.id} className="bg-gray-900 text-white">{brand.name}</option>
              ))}
            </select>
            <select
              value={selectedBudget}
              onChange={(e) => setSelectedBudget(e.target.value)}
              className={selectClassName}
              style={selectStyle}
            >
              {budgetRanges.map((range) => (
                <option key={range.value} value={range.value} className="bg-gray-900 text-white">{range.label}</option>
              ))}
            </select>
            <select
              value={selectedFuel}
              onChange={(e) => setSelectedFuel(e.target.value)}
              className={selectClassName}
              style={selectStyle}
            >
              {fuelTypes.map((fuel) => (
                <option key={fuel.value} value={fuel.value} className="bg-gray-900 text-white">{fuel.label}</option>
              ))}
            </select>
            <select
              value={selectedFiscalPower}
              onChange={(e) => setSelectedFiscalPower(e.target.value)}
              className={selectClassName}
              style={selectStyle}
              title="Puissance fiscale (CV fiscaux), base de la vignette"
            >
              {fiscalPowerOptions.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-gray-900 text-white">{opt.label}</option>
              ))}
            </select>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={maxBudget}
              onChange={(e) => setMaxBudget(e.target.value)}
              placeholder="BUDGET MAX (DH)"
              aria-label="Budget maximum en DH"
              className="col-span-2 w-full px-2.5 py-2.5 bg-white/10 border border-white/20 rounded-xl text-sm text-white placeholder-white/70 focus:border-secondary focus:ring-1 focus:ring-secondary/40 outline-none transition-all duration-200"
            />
          </div>
          <p className="text-[10px] leading-snug text-white/65 mb-2">
            Puissance fiscale&nbsp;: CV fiscaux, base de la vignette · VUL&nbsp;: véhicule utilitaire léger
          </p>

          {/* Price Slider + Search Button */}
          <div className="flex flex-col gap-1.5">
            {/* Price Range Slider */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-xs font-medium text-white/85">{formatPrice(priceRange[0])}</span>
                <span className="text-xs font-medium text-white/65">Prix</span>
                <span className="text-xs font-medium text-white/85">{priceRange[1] >= 1000000 ? `+${formatPrice(priceRange[1])}` : formatPrice(priceRange[1])}</span>
              </div>
              <div className="relative h-6 flex items-center">
                <div className="absolute left-0 right-0 h-1.5 bg-white/20 rounded-full" />
                <div
                  className="absolute h-1.5 bg-secondary rounded-full"
                  style={{
                    left: `${(priceRange[0] / 1000000) * 100}%`,
                    right: `${100 - (priceRange[1] / 1000000) * 100}%`,
                  }}
                />
                <input
                  type="range"
                  min="0"
                  max="1000000"
                  step="10000"
                  value={priceRange[0]}
                  onChange={(e) => setPriceRange([Math.min(Number(e.target.value), priceRange[1] - 10000), priceRange[1]])}
                  className={`${sliderThumbClass} z-30`}
                />
                <input
                  type="range"
                  min="0"
                  max="1000000"
                  step="10000"
                  value={priceRange[1]}
                  onChange={(e) => setPriceRange([priceRange[0], Math.max(Number(e.target.value), priceRange[0] + 10000)])}
                  className={`${sliderThumbClass} z-40`}
                />
              </div>
            </div>

            {/* Search Button + Result Count */}
            <div className="flex flex-col gap-1">
              {resultCount !== null && (
                <p className="text-sm text-white/85 text-center">
                  {resultCount.toLocaleString('fr-FR')} résultat{resultCount !== 1 ? 's' : ''}
                </p>
              )}
              <button
                type="button"
                onClick={handleSearch}
                className="w-full px-6 py-3 bg-secondary hover:bg-secondary-600 text-white text-sm font-semibold rounded-xl transition-colors duration-200 flex items-center gap-2 justify-center"
              >
                <Search className="h-4 w-4" />
                Rechercher
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
