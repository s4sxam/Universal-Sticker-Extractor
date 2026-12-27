import { ReactCompareSlider, ReactCompareSliderImage } from 'react-compare-slider'

export default function CutoutCompare({ originalUrl, cutoutUrl, label = 'Compare original and cutout' }) {
  return (
    <div className="cutout-compare-shell checker" aria-label={label}>
      <span className="compare-pill left">Original</span>
      <span className="compare-pill right">Cutout</span>
      <ReactCompareSlider
        defaultPosition={50}
        itemOne={<ReactCompareSliderImage src={originalUrl} alt="Original image" style={{ objectFit: 'contain' }} />}
        itemTwo={<ReactCompareSliderImage src={cutoutUrl} alt="Cutout result" style={{ objectFit: 'contain' }} />}
        style={{ width: '100%', height: '240px' }}
      />
    </div>
  )
}
