const base = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

export const Icone = {
  visao: () => (<svg {...base}><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>),
  mercado: () => (<svg {...base}><path d="M6 4v16M6 8h-2v7h2M12 3v18M12 6h2v8h-2M18 6v14M18 10h-2v5h2" /></svg>),
  comparar: () => (<svg {...base}><path d="M3 17l5-6 4 3 4-7 5 5" /><path d="M3 20l5-3 4 1 4-3 5 1" opacity=".55" /></svg>),
  carteira: () => (<svg {...base}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18" /></svg>),
  wealth: () => (<svg {...base}><path d="M12 3l9 5-9 5-9-5 9-5z" /><path d="M3 13l9 5 9-5" /><path d="M3 17l9 5 9-5" opacity=".55" /></svg>),
  assessores: () => (<svg {...base}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.5 3.5 5.2" /></svg>),
  macro: () => (<svg {...base}><path d="M3 19c3-9 6-12 9-12s5 2 9 0" /><path d="M3 21h18" /></svg>),
  laboratorio: () => (<svg {...base}><path d="M9 3h6M10 3v6l-5.5 9.5A2 2 0 0 0 6.2 21h11.6a2 2 0 0 0 1.7-2.5L14 9V3" /><path d="M7.5 15h9" /></svg>),
  metodo: () => (<svg {...base}><path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5v-15z" /><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20" /><path d="M9 8h7M9 12h5" /></svg>),
  menu: () => (<svg {...base}><path d="M4 7h16M4 12h16M4 17h16" /></svg>),
  busca: () => (<svg {...base}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>),
  desk: () => (<svg {...base}><path d="M3 3v18h18" /><path d="M7 15l3-4 3 2 5-7" /></svg>),
}
