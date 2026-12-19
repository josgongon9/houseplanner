const currency = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const signedCurrency = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', signDisplay: 'exceptZero' });
const percentage = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 1 });
const roiPercentage = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

export const formatMoney = amount => currency.format(amount);
export const formatSignedMoney = amount => signedCurrency.format(amount);
export const formatShare = fraction => percentage.format(fraction);
export const formatROI = value => value == null ? '—' : `${roiPercentage.format(value)} %`;
