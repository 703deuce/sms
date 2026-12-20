import { ImageResponse } from 'next/og'

export const alt = 'Transovo Free Chat — Free AI Chat with Verified Live Citations'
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
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '56px 68px',
          background: 'linear-gradient(145deg, #eaf2ff 0%, #ffffff 55%, #f8fafd 100%)',
          fontFamily: 'sans-serif',
          color: '#0b1f33',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '12px',
                background: '#1652f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                fontSize: '22px',
                fontWeight: 800,
              }}
            >
              T
            </div>
            <div style={{ fontSize: '26px', fontWeight: 800 }}>Transovo AI</div>
          </div>
          <div
            style={{
              padding: '8px 18px',
              borderRadius: '999px',
              background: '#eaf2ff',
              color: '#1652f0',
              fontSize: '18px',
              fontWeight: 700,
            }}
          >
            Free Chat · Unlimited · No Sign-Up
          </div>
        </div>

        {/* Center Hero */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div
            style={{
              fontSize: '60px',
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: '-0.03em',
            }}
          >
            Ask anything free. Verify every [1] at the source.
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '18px 24px',
              borderRadius: '18px',
              background: '#ffffff',
              border: '1px solid #d7e3f4',
              boxShadow: '0 14px 36px rgba(11, 31, 51, 0.06)',
            }}
          >
            <div style={{ fontSize: '22px', color: '#64748b' }}>
              Search the live web and open the exact highlighted sentence behind every claim...
            </div>
            <div
              style={{
                padding: '10px 22px',
                borderRadius: '999px',
                background: '#1652f0',
                color: '#ffffff',
                fontSize: '18px',
                fontWeight: 700,
              }}
            >
              Try Free →
            </div>
          </div>
        </div>

        {/* Bottom 3 Product Cards */}
        <div style={{ display: 'flex', gap: '18px' }}>
          {[
            { title: 'Verified citations', desc: 'Every [1] links to the exact highlighted source passage' },
            { title: 'YouTube timestamps', desc: 'Jump straight to the moment a claim was spoken' },
            { title: 'Files & exact math', desc: 'Upload PDFs, images and audio, and get precise answers' },
          ].map((card) => (
            <div
              key={card.title}
              style={{
                flex: 1,
                padding: '20px 22px',
                borderRadius: '18px',
                background: '#ffffff',
                border: '1px solid #dbe6f5',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <div style={{ fontSize: '20px', fontWeight: 700, color: '#1652f0' }}>{card.title}</div>
              <div style={{ fontSize: '16px', color: '#4b5f73', lineHeight: 1.35 }}>{card.desc}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  )
}
