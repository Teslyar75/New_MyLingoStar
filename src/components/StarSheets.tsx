/** Окна «Все приложения Star Typing» и «Поделиться» с QR-кодом в цветах скина. */
import { useLanguage } from '../i18n/LanguageContext';
import { AllApps, ShareApp, Sheet, type Look } from '../star/parts';
import { text } from '../star/texts';
import { colors } from '../theme';

export type StarSheet = 'apps' | 'share' | null;

export const starLook = (): Look => ({
  bg: colors.bg, surface: colors.card, text: colors.text, muted: colors.muted, accent: colors.accent, danger: colors.danger,
});

export function StarSheets({ sheet, onClose }: { sheet: StarSheet; onClose: () => void }) {
  const { interfaceLanguage: lang } = useLanguage();
  const props = { app: 'languages' as const, name: 'MyLingoStar', lang, look: starLook() };
  return (
    <>
      <Sheet {...props} open={sheet === 'apps'} title={text(lang, 'apps')} onClose={onClose}><AllApps {...props} /></Sheet>
      <Sheet {...props} open={sheet === 'share'} title={text(lang, 'share_title')} onClose={onClose}><ShareApp {...props} /></Sheet>
    </>
  );
}
