// Styles.html を作るための設定（Gemini 原本の tailwind.config と同じ中身。フォントだけヒラギノに置き換え）
module.exports = {
  content: [__dirname + '/../index.html'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Hiragino Kaku Gothic ProN"', '"Hiragino Sans"', '"Noto Sans JP"', 'sans-serif'],
        rounded: ['"Hiragino Maru Gothic ProN"', '"Hiragino Kaku Gothic ProN"', '"Hiragino Sans"', '"Noto Sans JP"', 'sans-serif'],
      },
      colors: {
        lantern: { 100: '#fef3c7', 300: '#fcd34d', 400: '#f59e0b', 500: '#d97706' },
        mineral: { 300: '#6ee7b7', 400: '#34d399', 500: '#10b981' }
      }
    }
  }
};
