import type { Persona } from '../walkthrough/stages.ts'

const PRODUCTS = {
  foundry: { logo: 'M', name: 'Microsoft Foundry', className: '' },
  fabric: { logo: 'F', name: 'Microsoft Fabric', className: 'fabric' },
}

interface Props {
  product: keyof typeof PRODUCTS
  crumb: string
  persona?: Persona
}

export default function AppBar({ product, crumb, persona }: Props) {
  const { logo, name, className } = PRODUCTS[product]
  return (
    <div className="app-bar">
      <div className="app-identity">
        <span className={`app-logo ${className}`} aria-hidden="true">{logo}</span>
        <div><div className="app-title">{name}</div><div className="app-crumb">{crumb}</div></div>
      </div>
      {persona && (
        <div className="persona">
          <span className="persona-name">{persona.name}</span>
          <span className={`avatar ${persona.avatar}`} aria-hidden="true">{persona.initials}</span>
        </div>
      )}
    </div>
  )
}
