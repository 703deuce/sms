import { ImageResponse } from 'next/og'

export const alt = 'Transovo Builder — Design-First AI Website & SaaS App Builder'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'stretch',
          padding: '56px 64px',
          background: 'linear-gradient(135deg, #eaf2ff 0%, #ffffff 55%, #f8fafd 100%)',
          fontFamily: 'sans-serif',
          color: '#0b1f33',
        }}
      >
        {/* Left Copy */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: '580px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: '#1652f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                fontSize: '20px',
                fontWeight: 700,
              }}
            >
              T
            </div>
            <div style={{ fontSize: '24px', fontWeight: 700 }}>Transovo Builder</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div
              style={{
                display: 'flex',
                alignSelf: 'flex-start',
                padding: '8px 16px',
                borderRadius: '999px',
                background: '#eaf2ff',
                color: '#1652f0',
                fontSize: '18px',
                fontWeight: 700,
              }}
            >
              Design-First AI Builder · No Login Required
            </div>
            <div
              style={{
                fontSize: '52px',
                fontWeight: 800,
                lineHeight: 1.08,
                letterSpacing: '-0.03em',
              }}
            >
              Websites & left-sidebar SaaS apps, live in minutes.
            </div>
            <div style={{ fontSize: '22px', lineHeight: 1.4, color: '#4b5f73' }}>
              Instant *.sites.transovo.ai previews, point-and-click visual editing, and 1-click backend handoff.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px' }}>
            {['Left-Sidebar SaaS', 'Visual Click-to-Edit', '*.sites.transovo.ai'].map((pill) => (
              <div
                key={pill}
                style={{
                  padding: '10px 16px',
                  borderRadius: '12px',
                  background: '#ffffff',
                  border: '1px solid #d7e3f4',
                  fontSize: '16px',
                  fontWeight: 600,
                }}
              >
                {pill}
              </div>
            ))}
          </div>
        </div>

        {/* Right Miniature SaaS Browser Frame */}
        <div
          style={{
            width: '450px',
            display: 'flex',
            flexDirection: 'column',
            borderRadius: '24px',
            background: '#ffffff',
            border: '1px solid #dbe6f5',
            overflow: 'hidden',
            boxShadow: '0 20px 50px rgba(11, 31, 51, 0.08)',
          }}
        >
          {/* Browser bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '14px 18px',
              borderBottom: '1px solid #e2ebf5',
              background: '#f8fafd',
            }}
          >
            <div style={{ width: '10px', height: '10px', borderRadius: '999px', background: '#10b981' }} />
            <div style={{ fontSize: '14px', fontWeight: 600, color: '#4b5f73' }}>
              fleetpulse.sites.transovo.ai
            </div>
          </div>

          {/* Left-Sidebar SaaS Body */}
          <div style={{ display: 'flex', flex: 1 }}>
            <div
              style={{
                width: '130px',
                borderRight: '1px solid #e2ebf5',
                padding: '18px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                background: '#ffffff',
              }}
            >
              <div style={{ fontSize: '14px', fontWeight: 700, color: '#0b1f33' }}>FleetPulse</div>
              {['Overview', 'Shipments', 'Fleet', 'Reports', 'Settings'].map((nav, idx) => (
                <div
                  key={nav}
                  style={{
                    padding: '6px 10px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: idx === 0 ? 700 : 500,
                    background: idx === 0 ? '#eaf2ff' : 'transparent',
                    color: idx === 0 ? '#1652f0' : '#4b5f73',
                  }}
                >
                  {nav}
                </div>
              ))}
            </div>

            <div
              style={{
                flex: 1,
                padding: '20px',
                background: '#f8fafd',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div style={{ fontSize: '20px', fontWeight: 700, color: '#0b1f33' }}>
                Live Fleet Dispatch
              </div>
              <div style={{ display: 'flex', gap: '10px' }}>
                {[
                  { label: 'Active', val: '148' },
                  { label: 'On-Time', val: '99.2%' },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    style={{
                      flex: 1,
                      padding: '14px',
                      borderRadius: '12px',
                      background: '#ffffff',
                      border: '1px solid #e2ebf5',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                    }}
                  >
                    <div style={{ fontSize: '12px', color: '#4b5f73' }}>{kpi.label}</div>
                    <div style={{ fontSize: '22px', fontWeight: 800, color: '#0b1f33' }}>{kpi.val}</div>
                  </div>
                ))}
              </div>
              <div
                style={{
                  flex: 1,
                  borderRadius: '12px',
                  background: '#ffffff',
                  border: '1px solid #e2ebf5',
                  padding: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#0b1f33' }}>
                  Verified Pass 1 Craft
                </div>
                <div style={{ fontSize: '13px', color: '#1652f0', fontWeight: 600 }}>
                  Desktop · Tablet · Mobile Ready
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size },
  )
}
