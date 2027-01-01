use serde_json::Value;

pub fn parse(body: &[u8]) -> Result<Value, String> {
    serde_json::from_slice(body).map_err(|e| format!("bad response: {e}"))
}

pub fn parse_known(body: &[u8], root: &str) -> Result<Option<Value>, String> {
    let v = parse(body)?;
    let err = &v[root]["error"];
    if err["code"].as_str() == Some("Not Found") {
        return Ok(None);
    }
    if let Some(desc) = err["description"].as_str() {
        return Err(desc.to_string());
    }
    Ok(Some(v))
}

pub fn num(v: &Value) -> Option<f64> {
    v.as_f64().filter(|x| x.is_finite())
}

pub fn raw(v: &Value) -> Option<f64> {
    num(&v["raw"])
}

pub fn text(v: &Value) -> Option<String> {
    v.as_str().map(str::trim).filter(|s| !s.is_empty()).map(str::to_string)
}
