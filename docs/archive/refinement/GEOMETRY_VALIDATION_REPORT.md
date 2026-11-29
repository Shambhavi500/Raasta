# Geometry Validation Report

Ran `python -I tools/geometry/validate_geometry.py` on `app/app/src/main/assets/route_geometry.json` and `geometry_sources.json`:

- **Segments validated**: `67`
- **Required leg combinations verified**: `67 / 67`
- **Errors**: `0`
- **Warnings**: `0`

## Representative Measurements
| Leg | Classification | Vertices | Geometry Length | Expected (`corridor.json`) |
| --- | --- | --- | --- | --- |
| `METRO|Aqua Line|Ramwadi|Vanaz` | `SOURCE_PROVIDED` | 126 | 14,453 m | 14,660 m |
| `METRO|Aqua Line|Ramwadi|Anand Nagar` | `SOURCE_PROVIDED` | 109 | 13,459 m | 13,620 m |
| `METRO|Aqua Line|Ramwadi|Deccan Gymkhana` | `SOURCE_PROVIDED` | 83 | 9,701 m | 9,870 m |
| `BUS|235|Kharadi Gaon|Ramwadi Metro Station` | `NETWORK_RECONSTRUCTED` | 34 | 5,133 m | 4,900 m |
| `BUS|234|World Trade Center|Ramwadi Metro Station` | `NETWORK_RECONSTRUCTED` | 62 | 5,885 m | 5,570 m |
| `BUS|234|Eon Phase 2|Ramwadi Metro Station` | `NETWORK_RECONSTRUCTED` | 93 | 9,146 m | 8,650 m |
| `BUS|METRO SHUTTLE 20|World Trade Center No. 3 Kharadi|Ramwadi Metro Station` | `NETWORK_RECONSTRUCTED` | 56 | 7,923 m | 6,360 m |
| `BUS|METRO SHUTTLE 20|Common Zone Kharadi|Ramwadi Metro Station` | `NETWORK_RECONSTRUCTED` | 72 | 9,355 m | 7,540 m |
| `WALK||Deccan Gymkhana|Deccan Gymkhana` | `NETWORK_RECONSTRUCTED` | 9 | 323 m | 306 m |
| `WALK||Anand Nagar|Anand Nagar, Kothrud` | `NETWORK_RECONSTRUCTED` | 7 | 336 m | 328 m |
| `AUTO||World Trade Center, Kharadi|Deccan Gymkhana` | `NETWORK_RECONSTRUCTED` | 119 | 15,562 m | 15,540 m |

Also verified at runtime by `web/src/engine/geometry.test.ts` (`4 / 4` tests passing).
