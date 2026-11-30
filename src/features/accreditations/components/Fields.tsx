import type { DataFields } from '../domain/models';
import { useBrands } from '../../brands/components/useBrands';
import type { Field } from '../domain/fields';
import { uppercaseWithoutAccents } from '../domain/inputFormat';
import { NumberWithUnit } from './NumberWithUnit';
import { parseTechnicalQuantity, quantityUnits } from '../domain/technicalQuantities';
import { SearchSelect } from '../../../shared/ui/SearchSelect';
import { useContractors } from '../../contractors/components/useContractors';
export function Fields({
  fields,
  data,
  errors,
  onChange,
}: {
  fields: Field[];
  data: DataFields;
  errors: Record<string, string>;
  onChange: (data: DataFields) => void;
}) {
  const { catalog, error, status } = useContractors();
  const brands = useBrands();
  const brandNames = brands.catalog.brands.filter((b) => b.active).map((b) => b.name);
  const brandOptions = [
    ...brandNames,
    ...(data.brand && data.brand !== 'Otro' && !brandNames.includes(data.brand)
      ? [data.brand]
      : []),
    'Otro',
  ];
  const companies = catalog.companies.filter(
    (c) => c.active !== false && c.sites.includes(data.site),
  );
  const equipment = fields.some((f) => f.key === 'capacity');
  function change(key: string, value: string) {
    if (key === 'site') {
      const company = catalog.companies.find(
        (c) => c.id === data.companyId && c.name === data.company,
      );
      onChange({
        ...data,
        site: value,
        ...(company?.sites.includes(value) ? {} : { company: '', companyId: '' }),
      });
    } else onChange({ ...data, [key]: value });
  }
  return (
    <>
      {brands.error && (
        <p className="acc-notice">
          No se pudo actualizar el catálogo de marcas. Se conserva la marca registrada y el catálogo
          inicial; no se modificará automáticamente el expediente.
        </p>
      )}
      {error && (
        <p className="acc-error" role="alert">
          {error} Reintenta la conexión antes de elegir una empresa.
        </p>
      )}
      <div className="acc-fields acc-compact-fields">
        {fields.map((f) => {
          const quantityField = f.key === 'capacity' || f.key === 'height' ? f.key : undefined;
          const parsed = quantityField
            ? parseTechnicalQuantity(data[f.key] ?? '', quantityField, data[`${f.key}Unit`])
            : undefined;
          const unit = quantityField
            ? (parsed?.unit ?? data[`${f.key}Unit`] ?? quantityUnits[quantityField][0])
            : undefined;
          const numericValue =
            parsed && /[a-z]/i.test(data[f.key] ?? '') ? String(parsed.value) : (data[f.key] ?? '');
          const errorId = errors[f.key] ? `error-${f.key}` : undefined;
          return (
            <div className={`acc-field field-${f.key}`} key={f.key}>
              <label htmlFor={`field-${f.key}`}>
                {f.label}
                {f.required ? ' *' : ''}
              </label>
              {f.key === 'company' ? (
                <>
                  <SearchSelect
                    key={data.site}
                    id="field-company"
                    label={f.label}
                    disabled={!data.site || !!error || status.phase === 'loading'}
                    value={
                      companies.some((c) => c.id === data.companyId)
                        ? data.companyId
                        : data.company || ''
                    }
                    invalid={!!errors.company}
                    describedBy={errorId}
                    options={companies.map((c) => ({ value: c.id, label: c.name }))}
                    onChange={(id) => {
                      const company = companies.find((c) => c.id === id);
                      if (company)
                        onChange({ ...data, companyId: company.id, company: company.name });
                    }}
                  />
                  {data.company &&
                    !companies.some((c) => c.id === data.companyId && c.name === data.company) && (
                      <small>
                        Empresa histórica. Selecciónala desde el catálogo para actualizar su
                        correspondencia.
                      </small>
                    )}
                </>
              ) : f.key === 'brand' ? (
                <>
                  <SearchSelect
                    id="field-brand"
                    label={f.label}
                    value={data.brand ?? ''}
                    options={brandOptions.map((value) => ({
                      value,
                      label:
                        value +
                        (value !== 'Otro' && !brandNames.includes(value) ? ' (histórica)' : ''),
                    }))}
                    invalid={!!errors.brand}
                    describedBy={errorId}
                    onChange={(value) =>
                      onChange({
                        ...data,
                        brand: value,
                        brandId: brands.catalog.brands.find((b) => b.name === value)?.id ?? '',
                        brandOther: '',
                      })
                    }
                  />
                  {data.brand === 'Otro' && (
                    <label className="acc-field">
                      Especificar marca
                      <input
                        value={data.brand === 'Otro' ? (data.brandOther ?? '') : data.brand}
                        required
                        maxLength={100}
                        onChange={(e) =>
                          onChange({ ...data, brand: 'Otro', brandOther: e.target.value })
                        }
                      />
                    </label>
                  )}
                </>
              ) : f.options ? (
                <select
                  id={`field-${f.key}`}
                  required={f.required}
                  value={data[f.key] ?? ''}
                  aria-invalid={!!errors[f.key]}
                  aria-describedby={errorId}
                  onChange={(e) => change(f.key, e.target.value)}
                >
                  <option value="">Seleccionar</option>
                  {f.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : unit ? (
                <NumberWithUnit
                  id={`field-${f.key}`}
                  value={numericValue}
                  unit={unit}
                  units={quantityField ? quantityUnits[quantityField] : undefined}
                  unitLabel={`Unidad de ${f.label.toLocaleLowerCase('es')}`}
                  onUnitChange={(selected) =>
                    onChange({
                      ...data,
                      [f.key]: numericValue,
                      [`${f.key}Unit`]: selected,
                    })
                  }
                  required={f.required}
                  invalid={!!errors[f.key]}
                  errorId={errorId}
                  onChange={(value) =>
                    onChange({ ...data, [f.key]: value, [`${f.key}Unit`]: unit })
                  }
                />
              ) : (
                <div>
                  <input
                    id={`field-${f.key}`}
                    type={f.type ?? 'text'}
                    inputMode={f.key === 'identity' && equipment ? 'numeric' : undefined}
                    required={f.required}
                    value={data[f.key] ?? ''}
                    aria-invalid={!!errors[f.key]}
                    aria-describedby={errorId}
                    onChange={(e) =>
                      change(
                        f.key,
                        ['registrant', 'position', 'name'].includes(f.key)
                          ? uppercaseWithoutAccents(e.target.value)
                          : f.key === 'model'
                            ? e.target.value.toLocaleUpperCase('es')
                            : e.target.value,
                      )
                    }
                  />
                </div>
              )}
              {errors[f.key] && (
                <span id={errorId} className="acc-error">
                  {errors[f.key]}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
