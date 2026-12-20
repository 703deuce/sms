import { ImageResponse } from 'next/og'

export const alt = 'Transovo Images — Free AI Image Generator, Logos & Transparent PNGs'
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
          background: 'linear-gradient(135deg, #f0f6ff 0%, #ffffff 55%, #f8fafd 100%)',
          fontFamily: 'sans-serif',
          color: '#0b1f33',
        }}
      >
        {/* Left Copy Column */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: '620px',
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
            <div style={{ fontSize: '24px', fontWeight: 700, color: '#0b1f33' }}>
              Transovo Images
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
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
              Free Forever · No Sign-Up · Private by Default
            </div>
            <div
              style={{
                fontSize: '54px',
                fontWeight: 800,
                lineHeight: 1.08,
                letterSpacing: '-0.03em',
                color: '#0b1f33',
              }}
            >
              Studio visuals, logos & true transparent PNGs.
            </div>
            <div style={{ fontSize: '22px', lineHeight: 1.4, color: '#4b5f73' }}>
              Create editorial photos, Signature Styles, die-cut stickers, and plain-English edits in seconds.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px' }}>
            {['True Alpha PNGs', 'Signature Styles', 'Instant Edit', '1× / 4× / 8×'].map((pill) => (
              <div
                key={pill}
                style={{
                  padding: '10px 16px',
                  borderRadius: '12px',
                  background: '#ffffff',
                  border: '1px solid #d7e3f4',
                  fontSize: '16px',
                  fontWeight: 600,
                  color: '#0b1f33',
                }}
              >
                {pill}
              </div>
            ))}
          </div>
        </div>

        {/* Right Collage Frame */}
        <div
          style={{
            width: '410px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            padding: '20px',
            borderRadius: '28px',
            background: '#ffffff',
            border: '1px solid #dbe6f5',
            boxShadow: '0 20px 50px rgba(11, 31, 51, 0.08)',
          }}
        >
          <div
            style={{
              flex: 1,
              borderRadius: '18px',
              background: 'linear-gradient(135deg, #1652f0 0%, #3b82f6 100%)',
              padding: '22px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              color: '#ffffff',
            }}
          >
            <div style={{ fontSize: '14px', fontWeight: 700, opacity: 0.9 }}>
              EDITORIAL & SIGNATURE STYLES
            </div>
            <div style={{ fontSize: '26px', fontWeight: 700, lineHeight: 1.2 }}>
              Art-directed output in one prompt
            </div>
          </div>

          <div style={{ display: 'flex', gap: '14px', height: '180px' }}>
            <div
              style={{
                flex: 1,
                borderRadius: '18px',
                background: '#f1f5f9',
                border: '1px solid #dbe6f5',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#1652f0',
                  background: '#ffffff',
                  padding: '4px 10px',
                  borderRadius: '999px',
                  alignSelf: 'flex-start',
                }}
              >
                Transparent PNG
              </div>
              <div style={{ fontSize: '18px', fontWeight: 700, color: '#0b1f33' }}>
                Clean alpha cutouts
              </div>
            </div>
            <div
              style={{
                flex: 1,
                borderRadius: '18px',
                background: '#0b1f33',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                color: '#ffffff',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#93c5fd' }}>
                ZERO WATERMARKS
              </div>
              <div style={{ fontSize: '18px', fontWeight: 700 }}>
                transovo.ai/images
              </div>
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size },
  )
}
