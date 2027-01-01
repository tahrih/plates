'use strict';
/* Starter ingredients, per 100 g: [name, kcal, protein, carbs, fat, usual grams, unit name, unit grams].
   Typical values for unbranded foods, close to USDA FoodData Central. People can edit every one. */
const STARTERS = [
  ['Chicken breast, raw', 120, 22.5, 0, 2.6, 180], ['Chicken breast, cooked', 165, 31, 0, 3.6, 150], ['Chicken thigh, skinless, cooked', 209, 26, 0, 10.9, 150],
  ['Turkey breast, cooked', 147, 30.1, 0, 2.1, 150], ['Beef, lean, cooked', 200, 29, 0, 8.5, 150], ['Kefta (minced beef), cooked', 250, 25.9, 0, 15.4, 130],
  ['Lamb, lean, cooked', 191, 28.3, 0, 7.7, 150], ['Tuna in water, drained', 116, 25.5, 0, 0.8, 120], ['Sardines in oil, drained', 208, 24.6, 0, 11.5, 90],
  ['Salmon, cooked', 206, 22.1, 0, 12.4, 140], ['White fish, cooked', 105, 22.8, 0, 0.9, 160], ['Shrimp, cooked', 99, 24, 0.2, 0.3, 130],
  ['Egg, whole', 143, 12.6, 0.7, 9.5, 100, 'egg', 50], ['Egg white', 52, 10.9, 0.7, 0.2, 99, 'egg white', 33],
  ['Whey protein powder', 400, 80, 8, 6, 30, 'scoop', 30], ['Greek yogurt, 0% fat', 59, 10.2, 3.6, 0.4, 170], ['Yogurt, plain', 61, 3.5, 4.7, 3.3, 125],
  ['Milk, whole', 61, 3.2, 4.8, 3.3, 250], ['Milk, semi-skimmed', 50, 3.3, 4.8, 2, 250], ['Cottage cheese, low fat', 82, 11, 4.3, 2.3, 150],
  ['Mozzarella', 299, 22.2, 2.4, 22.1, 40], ['Cheddar', 403, 22.9, 3.1, 33.3, 30],
  ['Rice, white, cooked', 130, 2.7, 28.2, 0.3, 180], ['Rice, white, raw', 365, 7.1, 80, 0.7, 70], ['Rice, brown, cooked', 123, 2.7, 25.6, 1, 180],
  ['Pasta, cooked', 158, 5.8, 30.9, 0.9, 200], ['Pasta, dry', 371, 13, 74.7, 1.5, 80], ['Couscous, cooked', 112, 3.8, 23.2, 0.2, 200],
  ['Quinoa, cooked', 120, 4.4, 21.3, 1.9, 180], ['Oats, dry', 379, 13.2, 67.7, 6.5, 50], ['Khobz (Moroccan bread)', 265, 8.5, 54, 1.5, 80],
  ['White bread', 266, 8.9, 49.4, 3.3, 60, 'slice', 30], ['Wholemeal bread', 252, 12.5, 42.7, 3.5, 64, 'slice', 32],
  ['Potato, boiled', 87, 1.9, 20.1, 0.1, 200], ['Sweet potato, boiled', 76, 1.4, 17.7, 0.1, 200],
  ['Lentils, cooked', 116, 9, 20.1, 0.4, 200], ['Chickpeas, cooked', 164, 8.9, 27.4, 2.6, 150], ['White beans, cooked', 139, 9.7, 25.1, 0.4, 180],
  ['Broccoli, cooked', 35, 2.4, 7.2, 0.4, 120], ['Tomato', 18, 0.9, 3.9, 0.2, 100], ['Cucumber', 15, 0.7, 3.6, 0.1, 100], ['Carrot', 41, 0.9, 9.6, 0.2, 80],
  ['Onion', 40, 1.1, 9.3, 0.1, 50], ['Red pepper', 31, 1, 6, 0.3, 80], ['Courgette', 17, 1.2, 3.1, 0.3, 120], ['Spinach', 23, 2.9, 3.6, 0.4, 80],
  ['Green beans, cooked', 35, 1.9, 7.9, 0.3, 120], ['Lettuce', 15, 1.4, 2.9, 0.2, 60], ['Aubergine, cooked', 35, 0.8, 8.7, 0.2, 120],
  ['Banana', 89, 1.1, 22.8, 0.3, 118, 'banana', 118], ['Apple', 52, 0.3, 13.8, 0.2, 180, 'apple', 180], ['Orange', 47, 0.9, 11.8, 0.1, 130, 'orange', 130],
  ['Dates', 277, 1.8, 75, 0.2, 48, 'date', 24], ['Strawberries', 32, 0.7, 7.7, 0.3, 150], ['Grapes', 69, 0.7, 18.1, 0.2, 120], ['Watermelon', 30, 0.6, 7.6, 0.2, 250],
  ['Avocado', 160, 2, 8.5, 14.7, 75], ['Olive oil', 884, 0, 0, 100, 10], ['Butter', 717, 0.9, 0.1, 81.1, 10], ['Olives', 145, 1, 3.8, 15.3, 30],
  ['Almonds', 579, 21.2, 21.6, 49.9, 30], ['Walnuts', 654, 15.2, 13.7, 65.2, 30], ['Peanuts', 567, 25.8, 16.1, 49.2, 30], ['Peanut butter', 598, 22.2, 22.3, 51.4, 30],
  ['Honey', 304, 0.3, 82.4, 0, 20], ['Sugar', 387, 0, 100, 0, 4, 'teaspoon', 4], ['Dark chocolate', 598, 7.8, 45.9, 42.6, 20],
].map(([name, kcal, protein, carbs, fat, serve, unit = '', unitG = 0]) => ({ id: 's-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''), name, kcal, protein, carbs, fat, serve, unit, unitG, updated: 0 }));

const MACROS = ['kcal', 'protein', 'carbs', 'fat'];
const r1 = n => Math.round(n * 10) / 10;
/* Items hold values per 100 g and an amount g */
const totals = items => Object.fromEntries(MACROS.map(k => [k, r1(items.reduce((a, i) => a + i[k] * i.g / 100, 0))]));

/* Mifflin-St Jeor resting energy x activity. Losing takes 15% off, gaining adds 10%. Protein 1.8 g per kg, a quarter of energy from fat, the rest carbs. */
function dailyNeeds({ sex, age, height, weight, activity, aim }) {
  const rest = 10 * weight + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161), light = weight / (height / 100) ** 2 < 18.5;
  const use = aim === 'lose' && light ? 'keep' : aim, upkeep = rest * activity;
  const kcal = Math.max(1200, Math.round(upkeep * ({ lose: 0.85, keep: 1, gain: 1.1 })[use] / 10) * 10);
  const protein = Math.round(Math.min(1.8 * weight, kcal * 0.35 / 4)), fat = Math.round(kcal * 0.25 / 9);
  return { kcal, protein, fat, carbs: Math.round((kcal - protein * 4 - fat * 9) / 4), upkeep: Math.round(upkeep / 10) * 10, changed: use !== aim };
}

/* Choose grams so the plate comes as close as possible to the aim, without straying to silly portions */
function amountsFor(items, aim) {
  const weight = { kcal: 3, protein: 3, carbs: 1, fat: 1 }, T = Object.fromEntries(MACROS.map(k => [k, Math.max(aim[k], k === 'kcal' ? 50 : 5)]));
  const s = items.map(i => i.serve || 100), x = [...s], lo = s.map(v => v * 0.25), hi = s.map(v => v * 2.5), pull = 0.01;
  for (let round = 0; round < 400; round++) items.forEach((it, i) => {
    let a = pull / s[i] ** 2, b = pull / s[i];
    for (const k of MACROS) {
      const c = it[k] / 100 / T[k], rest = items.reduce((t, o, j) => j === i ? t : t + o[k] * x[j] / 100, 0) / T[k];
      a += weight[k] * c * c; b += weight[k] * c * (1 - rest);
    }
    x[i] = Math.min(hi[i], Math.max(lo[i], b / a));
  });
  return x.map((g, i) => items[i].unitG ? Math.max(1, Math.round(g / items[i].unitG)) * items[i].unitG : g < 20 ? Math.max(1, Math.round(g)) : Math.round(g / 5) * 5);
}
if (typeof module !== 'undefined') module.exports = { STARTERS, totals, dailyNeeds, amountsFor };
