export const formulaVersion = 1
export const maxIngredients = 100
export const minRatio = 0.000001
export const maxMoney = 1_000_000
export const maxPortions = 100_000

// The Excel ratios are stored as fractions. The final three prices are independent inputs.
export const parameters = [
  ['variation', 'Margen de variación', 0.1, 0, 1, '%'],
  ['variableBase', 'Proporción base de costo variable', 0.35, minRatio, 1, '%'],
  ['laborRatio', 'Proporción de mano de obra', 0.30, 0, 1, '%'],
  ['cisRatio', 'Proporción CIS', 0.20, 0, 1, '%'],
  ['optimalTotal', 'Proporción de costo total óptimo', 0.85, minRatio, 1, '%'],
  ['vatFactor', 'Factor de precio con IVA', 1.1494, minRatio, 10, ''],
  ['netFactor', 'Factor de venta neta', 0.87, minRatio, 1, '%'],
  ['vatRatio', 'Proporción de IVA cobrado', 0.13, 0, 1, '%'],
  ['invoicedPrice', 'Precio facturado', 1, 0.01, maxMoney, 'Bs'],
  ['menuPrice', 'Precio de carta', 0, 0, maxMoney, 'Bs'],
  ['finalPrice', 'Precio final de venta', 0, 0, maxMoney, 'Bs'],
]

export const resultFields = [
  ['rawMaterials', 'Materia prima'],
  ['variationCost', 'Margen de variación'],
  ['preparation', 'Costo de preparación'],
  ['labor', 'Mano de obra'],
  ['cis', 'CIS (gastos generales)'],
  ['total', 'Costo total'],
  ['variablePerPortion', 'Costo variable por porción'],
  ['totalPerPortion', 'Costo total por porción'],
  ['priceFromVariable', 'Precio según costo variable óptimo'],
  ['priceFromTotal', 'Precio según costo total óptimo'],
  ['potentialPrice', 'Precio potencial sin IVA'],
  ['priceWithVat', 'Precio con IVA'],
  ['invoicedPrice', 'Precio facturado'],
  ['menuPrice', 'Precio de carta'],
  ['netPrice', 'Precio real de venta neto'],
  ['vatCollected', 'IVA cobrado por ración'],
  ['realRawMaterialPercent', '% real de costo de materia prima'],
  ['finalPrice', 'Precio final de venta'],
]

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const numberInRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max
const validText = (value, max) => typeof value === 'string' && value.trim().length > 0 &&
  value.length <= max && value.isWellFormed() && !/\p{Cc}/u.test(value)
const hasUnknownFields = (value, names) => Object.keys(value).some((name) => !names.includes(name))

export function validateCostInputs(input) {
  if (!object(input)) return [{ field: 'inputs', message: 'Indica las entradas de la ficha.' }]
  const errors = []
  const check = (field, valid, message) => { if (!valid) errors.push({ field, message }) }
  const bounds = (field, value, min, max) => check(field, numberInRange(value, min, max),
    `Indica un número entre ${min} y ${max}.`)

  check('inputs', !hasUnknownFields(input, ['name', 'code', 'portions', 'ingredients', 'parameters']), 'Usa los campos de la ficha.')
  check('name', validText(input.name, 120), 'Indica un nombre de hasta 120 caracteres.')
  check('code', validText(input.code, 40), 'Indica un código de hasta 40 caracteres.')
  check('portions', Number.isInteger(input.portions) && numberInRange(input.portions, 1, maxPortions),
    `Indica un número entero entre 1 y ${maxPortions}.`)
  if (!Array.isArray(input.ingredients) || input.ingredients.length < 1 || input.ingredients.length > maxIngredients) {
    errors.push({ field: 'ingredients', message: `Incluye entre 1 y ${maxIngredients} ingredientes.` })
  } else {
    input.ingredients.forEach((item, index) => {
      const prefix = `ingredients[${index}]`
      const fields = ['name', 'unit', 'quantity', 'unitCost', 'yield', 'mode', 'manualCost', 'included']
      if (!object(item) || hasUnknownFields(item, fields)) {
        errors.push({ field: prefix, message: 'Usa los campos del ingrediente.' })
        return
      }
      check(`${prefix}.name`, validText(item.name, 120), 'Indica un nombre de hasta 120 caracteres.')
      check(`${prefix}.unit`, validText(item.unit, 24), 'Indica una unidad de hasta 24 caracteres.')
      bounds(`${prefix}.quantity`, item.quantity, 0, maxMoney)
      bounds(`${prefix}.unitCost`, item.unitCost, 0, maxMoney)
      bounds(`${prefix}.yield`, item.yield, minRatio, 1)
      check(`${prefix}.mode`, item.mode === 'calculated' || item.mode === 'manual', 'Elige costo calculado o manual.')
      if (item.mode === 'manual') bounds(`${prefix}.manualCost`, item.manualCost, 0, maxMoney)
      else check(`${prefix}.manualCost`, item.manualCost === null, 'El costo manual debe estar vacío en modo calculado.')
      check(`${prefix}.included`, typeof item.included === 'boolean', 'Indica si se suma a materia prima.')
    })
  }
  if (!object(input.parameters) || hasUnknownFields(input.parameters, parameters.map(([field]) => field))) {
    errors.push({ field: 'parameters', message: 'Usa los parámetros de la ficha.' })
  } else {
    for (const [field, , , min, max] of parameters) {
      bounds(`parameters.${field}`, input.parameters[field], min, max)
    }
  }
  if (errors.length === 0) {
    const { ingredientCosts, ...results } = calculateProductionCosts(input)
    check('inputs', [...ingredientCosts, ...Object.values(results)].every((value) => numberInRange(value, 0, 1e12)),
      'Un resultado supera el límite de cálculo. Revisa cantidades, importes y proporciones.')
  }
  return errors
}

export function calculateProductionCosts({ ingredients, parameters, portions }) {
  const { variation, variableBase, laborRatio, cisRatio, optimalTotal, vatFactor, netFactor, vatRatio,
    invoicedPrice, menuPrice, finalPrice } = parameters
  const ingredientCosts = ingredients.map((item) => item.mode === 'manual'
    ? item.manualCost : item.unitCost / item.yield * item.quantity)
  const rawMaterials = ingredientCosts.reduce((sum, cost, index) => sum + (ingredients[index].included ? cost : 0), 0)
  const variationCost = rawMaterials * variation
  const preparation = rawMaterials + variationCost
  const labor = preparation * laborRatio / variableBase
  const cis = preparation * cisRatio / variableBase
  const total = preparation + labor + cis
  const variablePerPortion = preparation / portions
  const totalPerPortion = total / portions
  const priceFromVariable = variablePerPortion / variableBase
  const priceFromTotal = totalPerPortion / optimalTotal
  const potentialPrice = priceFromVariable
  const priceWithVat = potentialPrice * vatFactor
  const netPrice = invoicedPrice * netFactor
  const vatCollected = menuPrice * vatRatio
  const realRawMaterialPercent = variablePerPortion / netPrice * 100
  return { ingredientCosts, rawMaterials, variationCost, preparation, labor, cis, total, variablePerPortion,
    totalPerPortion, priceFromVariable, priceFromTotal, potentialPrice, priceWithVat, invoicedPrice, menuPrice,
    netPrice, vatCollected, realRawMaterialPercent, finalPrice }
}
