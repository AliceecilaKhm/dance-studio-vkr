import Ferme from './Ferme'

type Props = { title: string; label: string; compact?: boolean }

export default function StudioHeader({ title, label, compact = false }: Props) {
  return <header className={compact ? 'studio-header compact' : 'studio-header'}>
    <div className="studio-heading"><p>{label}</p><h1>{title}</h1></div>
    <div className="studio-stage"><Ferme /></div>
  </header>
}
