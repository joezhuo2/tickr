use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum EventImportance {
    #[default]
    All,
    Medium,
    #[serde(alias = "key")]
    High,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct EventFilter {
    pub countries: Vec<String>,
    pub importance: EventImportance,
}

impl Default for EventFilter {
    fn default() -> Self {
        Self { countries: vec!["US".into()], importance: EventImportance::All }
    }
}

const MAX_EVENT_COUNTRIES: usize = 100;

impl EventFilter {
    pub fn cleaned(self) -> Result<Self, String> {
        let mut countries: Vec<String> = Vec::with_capacity(self.countries.len());
        for c in self.countries {
            let c = c.trim().to_uppercase();
            if !(2..=3).contains(&c.len()) || !c.bytes().all(|b| b.is_ascii_uppercase()) {
                return Err(format!("Invalid country code {c:?}"));
            }
            if !countries.contains(&c) {
                countries.push(c);
            }
        }
        if countries.len() > MAX_EVENT_COUNTRIES {
            return Err(format!("At most {MAX_EVENT_COUNTRIES} countries can be selected"));
        }
        countries.sort();
        Ok(Self { countries, importance: self.importance })
    }
}
