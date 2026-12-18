/** 2026 Turkish Accounting & Payroll Calculators (all 8 tools from musavirmasasi.com/hesaplama/). */

// 2026 Turkish Income Tax Brackets (Ücret Gelirleri — GVK 103)
const TAX_BRACKETS_2026 = [
  { limit: 158000, rate: 0.15 },
  { limit: 330000, rate: 0.20 },
  { limit: 1200000, rate: 0.27 },
  { limit: 4300000, rate: 0.35 },
  { limit: Infinity, rate: 0.40 },
];

export const MIN_WAGE_GROSS_2026 = 26005.50;
export const KIDEM_CAP_2026 = 73729.87;
export const TCMB_AVANS_RATE_2026 = 39.75;
export const GECIKME_MONTHLY_2026 = 3.2;

function calcCumulativeIncomeTax(prevCum: number, addedBase: number): number {
  let remaining = addedBase;
  let cursor = prevCum;
  let tax = 0;
  for (const b of TAX_BRACKETS_2026) {
    if (remaining <= 0) break;
    if (cursor >= b.limit) continue;
    const room = b.limit - cursor;
    const slice = Math.min(remaining, room);
    tax += slice * b.rate;
    cursor += slice;
    remaining -= slice;
  }
  return tax;
}

export function calcGrossToNetSchedule2026(monthlyGross: number, discount5pt = true) {
  let cumBase = 0;
  let cumMinBase = 0;
  const sgkCap = MIN_WAGE_GROSS_2026 * 7.5;
  const months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

  return months.map((month) => {
    const sgkMatrah = Math.min(monthlyGross, sgkCap);
    const sgkEmp = sgkMatrah * 0.14;
    const unempEmp = sgkMatrah * 0.01;
    const gvBase = monthlyGross - sgkEmp - unempEmp;

    const minSgkEmp = MIN_WAGE_GROSS_2026 * 0.15;
    const minGvBase = MIN_WAGE_GROSS_2026 - minSgkEmp;

    const grossGv = calcCumulativeIncomeTax(cumBase, gvBase);
    const exemptGv = calcCumulativeIncomeTax(cumMinBase, minGvBase);
    const payableGv = Math.max(0, grossGv - exemptGv);

    cumBase += gvBase;
    cumMinBase += minGvBase;

    const grossDv = monthlyGross * 0.00759;
    const exemptDv = MIN_WAGE_GROSS_2026 * 0.00759;
    const payableDv = Math.max(0, grossDv - exemptDv);

    const net = monthlyGross - sgkEmp - unempEmp - payableGv - payableDv;

    const empSgkRate = discount5pt ? 0.1675 : 0.2175;
    const empSgk = sgkMatrah * empSgkRate;
    const empUnemp = sgkMatrah * 0.02;
    const employerCost = monthlyGross + empSgk + empUnemp;

    return {
      month,
      gross: round2(monthlyGross),
      sgkEmp: round2(sgkEmp + unempEmp),
      gv: round2(payableGv),
      dv: round2(payableDv),
      net: round2(net),
      employerCost: round2(employerCost),
      empSgk: round2(empSgk + empUnemp),
    };
  });
}

export function solveGrossFromTargetNet2026(targetNet: number): number {
  let lo = targetNet;
  let hi = targetNet * 2.2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const jan = calcGrossToNetSchedule2026(mid)[0].net;
    if (jan < targetNet) lo = mid;
    else hi = mid;
  }
  return round2((lo + hi) / 2);
}

export function calcKidemIhbar2026(grossSalary: number, years: number, months: number, days: number) {
  const totalYears = years + months / 12 + days / 365;
  const effectiveBase = Math.min(grossSalary, KIDEM_CAP_2026);
  const grossKidem = totalYears >= 1 ? effectiveBase * totalYears : 0;
  const kidemDv = grossKidem * 0.00759;
  const netKidem = grossKidem - kidemDv;

  const totalMonths = years * 12 + months + days / 30;
  const noticeWeeks = totalMonths < 6 ? 2 : totalMonths < 18 ? 4 : totalMonths < 36 ? 6 : 8;
  const grossIhbar = (grossSalary / 30) * (noticeWeeks * 7);
  const ihbarGv = grossIhbar * 0.15;
  const ihbarDv = grossIhbar * 0.00759;
  const netIhbar = grossIhbar - ihbarGv - ihbarDv;

  return {
    totalYears: round2(totalYears),
    effectiveBase: round2(effectiveBase),
    grossKidem: round2(grossKidem),
    kidemDv: round2(kidemDv),
    netKidem: round2(netKidem),
    noticeWeeks,
    grossIhbar: round2(grossIhbar),
    ihbarGv: round2(ihbarGv),
    ihbarDv: round2(ihbarDv),
    netIhbar: round2(netIhbar),
    totalNet: round2(netKidem + netIhbar),
  };
}

export function calcReeskont(nominalAmount: number, daysToMaturity: number, annualRate = TCMB_AVANS_RATE_2026) {
  // VUK 281/285 İç Iskonto Formülü: F = A - (A * 36000) / (36000 + m * t)
  const presentValue = (nominalAmount * 36000) / (36000 + annualRate * daysToMaturity);
  const reeskont = nominalAmount - presentValue;
  return {
    nominalAmount: round2(nominalAmount),
    presentValue: round2(presentValue),
    reeskont: round2(reeskont),
  };
}

export function calcGecikmeZammi(principal: number, daysLate: number, monthlyRate = GECIKME_MONTHLY_2026) {
  const dailyRate = monthlyRate / 30 / 100;
  const interest = principal * dailyRate * Math.max(0, daysLate);
  return {
    principal: round2(principal),
    interest: round2(interest),
    total: round2(principal + interest),
  };
}

export function calcAdat(balance: number, days: number, annualRate = TCMB_AVANS_RATE_2026, vatRate = 20) {
  const interest = (balance * annualRate * days) / 36500;
  const vat = interest * (vatRate / 100);
  return {
    interest: round2(interest),
    vat: round2(vat),
    total: round2(interest + vat),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
