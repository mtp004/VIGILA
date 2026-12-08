interface Step2Props {
  minCardValue: number;
  maxCardValue: number;
  minDiscountPercent: number;
  onChange: (field: string, value: number) => void;
}

const Step2Criteria = ({
  minCardValue,
  maxCardValue,
  minDiscountPercent,
  onChange,
}: Step2Props) => (
  <div>
    <p className="text-muted mb-3" style={{ fontSize: 14 }}>
      Set the card value range and minimum discount you want to be alerted on.
    </p>

    {/* Card value range */}
    <div className="mb-3">
      <label className="form-label" style={{ fontSize: 13, fontWeight: 500 }}>
        Card face value range
      </label>
      <div className="d-flex align-items-center gap-2">
        <div className="input-group" style={{ width: 130 }}>
          <span className="input-group-text" style={{ fontSize: 13 }}>$</span>
          <input
            type="number"
            className="form-control"
            min={0}
            value={minCardValue}
            onChange={(e) => onChange("minCardValue", Number(e.target.value))}
          />
        </div>
        <span style={{ color: "#adb5bd", fontSize: 14 }}>to</span>
        <div className="input-group" style={{ width: 130 }}>
          <span className="input-group-text" style={{ fontSize: 13 }}>$</span>
          <input
            type="number"
            className="form-control"
            min={0}
            value={maxCardValue}
            onChange={(e) => onChange("maxCardValue", Number(e.target.value))}
          />
        </div>
      </div>
      {minCardValue >= maxCardValue && (
        <div className="text-danger mt-1" style={{ fontSize: 12 }}>
          Min value must be less than max value.
        </div>
      )}
    </div>

    {/* Min discount */}
    <div className="mb-3">
      <label className="form-label" style={{ fontSize: 13, fontWeight: 500 }}>
        Minimum discount
      </label>
      <div className="d-flex align-items-center gap-2">
        <div className="input-group" style={{ width: 140 }}>
          <input
            type="number"
            className="form-control"
            min={0.5}
            max={99}
            step={0.5}
            value={minDiscountPercent}
            onChange={(e) =>
              onChange("minDiscountPercent", Number(e.target.value))
            }
          />
          <span className="input-group-text" style={{ fontSize: 13 }}>%</span>
        </div>
        <span style={{ fontSize: 13, color: "#6c757d" }}>off or more</span>
      </div>
    </div>

    {/* Preview */}
    <div
      style={{
        background: "#f8f9fa",
        border: "1px solid #e9ecef",
        borderRadius: 8,
        padding: "10px 14px",
        fontSize: 13,
        color: "#495057",
      }}
    >
      Alert me when a card worth{" "}
      <strong>
        ${minCardValue}–${maxCardValue}
      </strong>{" "}
      is available at <strong>{minDiscountPercent}% off</strong> or more.
    </div>
  </div>
);

export default Step2Criteria;