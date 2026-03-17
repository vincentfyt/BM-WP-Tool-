import React, { useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

/**
 * 基于 Leaflet 的公司地理分布地图
 */

// 国家中心点坐标 [lat, lng]
const COUNTRY_COORDS = {
  // 亚洲
  'China': [35.86, 104.19],
  'Japan': [36.20, 138.25],
  'South Korea': [35.91, 127.77],
  'Korea': [35.91, 127.77],
  'India': [20.59, 78.96],
  'Taiwan': [23.69, 120.96],
  'Singapore': [1.35, 103.82],
  'Hong Kong': [22.40, 114.11],
  'Thailand': [15.87, 100.99],
  'Malaysia': [4.21, 101.98],
  'Vietnam': [14.06, 108.28],
  'Indonesia': [-0.79, 113.92],
  'Philippines': [12.88, 121.77],
  
  // 北美
  'United States': [37.09, -95.71],
  'USA': [37.09, -95.71],
  'US': [37.09, -95.71],
  'Canada': [56.13, -106.35],
  'Mexico': [23.63, -102.55],
  
  // 南美
  'Brazil': [-14.24, -51.93],
  'Argentina': [-38.42, -63.62],
  'Chile': [-35.68, -71.54],
  
  // 欧洲
  'United Kingdom': [55.38, -3.44],
  'UK': [55.38, -3.44],
  'Germany': [51.17, 10.45],
  'France': [46.23, 2.21],
  'Italy': [41.87, 12.57],
  'Spain': [40.46, -3.75],
  'Netherlands': [52.13, 5.29],
  'Sweden': [60.13, 18.64],
  'Switzerland': [46.82, 8.23],
  'Poland': [51.92, 19.15],
  'Belgium': [50.50, 4.47],
  'Austria': [47.52, 14.55],
  'Norway': [60.47, 8.47],
  'Denmark': [56.26, 9.50],
  'Finland': [61.92, 25.75],
  'Ireland': [53.14, -7.69],
  'Portugal': [39.40, -8.22],
  'Greece': [39.07, 21.82],
  'Czech Republic': [49.82, 15.47],
  'Czechia': [49.82, 15.47],
  'Russia': [61.52, 105.32],
  
  // 大洋洲
  'Australia': [-25.27, 133.78],
  'New Zealand': [-40.90, 174.89],
  
  // 中东
  'Israel': [31.05, 34.85],
  'UAE': [23.42, 53.85],
  'United Arab Emirates': [23.42, 53.85],
  'Saudi Arabia': [23.89, 45.08],
  'Turkey': [38.96, 35.24],
  
  // 非洲
  'South Africa': [-30.56, 22.94],
  'Egypt': [26.82, 30.80],
  'Nigeria': [9.08, 8.68],
};

// 区域颜色
const getRegionColor = (country) => {
  const asiaCountries = ['China', 'Japan', 'South Korea', 'Korea', 'India', 'Taiwan', 'Singapore', 'Hong Kong', 'Thailand', 'Malaysia', 'Vietnam', 'Indonesia', 'Philippines'];
  const europeCountries = ['United Kingdom', 'UK', 'Germany', 'France', 'Italy', 'Spain', 'Netherlands', 'Sweden', 'Switzerland', 'Poland', 'Belgium', 'Austria', 'Norway', 'Denmark', 'Finland', 'Ireland', 'Portugal', 'Greece', 'Czech Republic', 'Czechia', 'Russia'];
  const americasCountries = ['United States', 'USA', 'US', 'Canada', 'Mexico', 'Brazil', 'Argentina', 'Chile'];
  
  if (asiaCountries.includes(country)) return '#10B981'; // 绿
  if (europeCountries.includes(country)) return '#8B5CF6'; // 紫
  if (americasCountries.includes(country)) return '#3B82F6'; // 蓝
  return '#F59E0B'; // 橙（其他）
};

function CompanyWorldMap({ 
  results, 
  onCountryClick = () => {},
  highlightCountries = []
}) {
  // 从 results 中提取国家数据
  const countryData = useMemo(() => {
    if (!results) return { byCountry: {}, total: 0, maxCount: 0 };

    const byCountry = {};
    let total = 0;

    const allCompanies = [];

    if (results.stabilityAnalysis) {
      const { coreCompanies = [], frequentCompanies = [], volatileCompanies = [] } = results.stabilityAnalysis;
      allCompanies.push(...coreCompanies, ...frequentCompanies, ...volatileCompanies);
    }

    const seen = new Set();
    allCompanies.forEach(company => {
      if (!company.vendorId || seen.has(company.vendorId)) return;
      seen.add(company.vendorId);
      
      const country = company.country || 'Unknown';
      
      if (!byCountry[country]) {
        byCountry[country] = {
          count: 0,
          companies: [],
        };
      }
      
      byCountry[country].count++;
      byCountry[country].companies.push(company);
      total++;
    });

    const maxCount = Math.max(...Object.values(byCountry).map(d => d.count), 1);

    return { byCountry, total, maxCount };
  }, [results]);

  // 排序后的国家列表
  const sortedCountries = useMemo(() => {
    return Object.entries(countryData.byCountry)
      .sort((a, b) => b[1].count - a[1].count);
  }, [countryData.byCountry]);

  if (!results) {
    return (
      <div className="world-map-empty">
        <span className="empty-icon">🌍</span>
        <p>执行对比分析后查看公司地理分布</p>
      </div>
    );
  }

  return (
    <div className="world-map-container">
      {/* 标题 */}
      <div className="world-map-header">
        <h3 className="section-title">
          <span className="title-icon">🌍</span>
          公司地理分布
        </h3>
        <div className="map-stats">
          <strong>{countryData.total}</strong> 家公司
          <span className="stat-divider">|</span>
          <strong>{Object.keys(countryData.byCountry).length}</strong> 个国家/地区
        </div>
      </div>

      {/* Leaflet 地图 */}
      <div className="leaflet-map-wrapper">
        <MapContainer
          center={[25, 100]}
          zoom={2}
          minZoom={1}
          maxZoom={6}
          style={{ height: '400px', width: '100%', borderRadius: '8px' }}
          scrollWheelZoom={true}
        >
          {/* 底图 - 使用深色风格 */}
          <TileLayer
            attribution='&copy; <a href="https://carto.com/">CARTO</a>'
            url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          />
          
          {/* 国家气泡标记 */}
          {sortedCountries.map(([country, data]) => {
            const coords = COUNTRY_COORDS[country];
            if (!coords) return null;

            const radius = Math.max(8, Math.min(30, 6 + data.count * 4));
            const color = getRegionColor(country);
            const isHighlighted = highlightCountries.includes(country);

            return (
              <CircleMarker
                key={country}
                center={coords}
                radius={radius}
                pathOptions={{
                  color: isHighlighted ? '#fff' : color,
                  fillColor: color,
                  fillOpacity: 0.8,
                  weight: isHighlighted ? 3 : 1,
                }}
                eventHandlers={{
                  click: () => onCountryClick(country, data),
                }}
              >
                <Tooltip direction="top" offset={[0, -10]} permanent={data.count >= 3}>
                  <div style={{ textAlign: 'center', fontWeight: 'bold' }}>
                    {data.count}
                  </div>
                </Tooltip>
                <Popup>
                  <div style={{ minWidth: '150px' }}>
                    <h4 style={{ margin: '0 0 8px 0' }}>{country}</h4>
                    <p style={{ margin: '0 0 4px 0' }}>
                      <strong>{data.count}</strong> 家公司
                    </p>
                    <ul style={{ margin: '8px 0 0 0', paddingLeft: '16px', fontSize: '12px' }}>
                      {data.companies.slice(0, 5).map(c => (
                        <li key={c.vendorId}>{c.name}</li>
                      ))}
                      {data.companies.length > 5 && (
                        <li style={{ color: '#888' }}>...还有 {data.companies.length - 5} 家</li>
                      )}
                    </ul>
                  </div>
                </Popup>
              </CircleMarker>
            );
          })}
        </MapContainer>
      </div>

      {/* 国家排行榜 */}
      <div className="country-ranking">
        <h4 className="ranking-title">国家/地区排行</h4>
        <div className="ranking-list">
          {sortedCountries.slice(0, 10).map(([country, data], index) => {
            const color = getRegionColor(country);
            const isHighlighted = highlightCountries.includes(country);
            
            return (
              <div 
                key={country} 
                className={`ranking-item ${isHighlighted ? 'highlighted' : ''}`}
                onClick={() => onCountryClick(country, data)}
              >
                <span className="ranking-position">#{index + 1}</span>
                <span className="ranking-country">{country}</span>
                <div className="ranking-bar-wrapper">
                  <div 
                    className="ranking-bar"
                    style={{ 
                      width: `${(data.count / countryData.maxCount) * 100}%`,
                      backgroundColor: color
                    }}
                  />
                </div>
                <span className="ranking-count" style={{ color }}>{data.count}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 图例 */}
      <div className="map-legend">
        <div className="legend-item">
          <span className="legend-dot" style={{ backgroundColor: '#10B981' }}></span>
          <span className="legend-label">Asia</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot" style={{ backgroundColor: '#8B5CF6' }}></span>
          <span className="legend-label">Europe</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot" style={{ backgroundColor: '#3B82F6' }}></span>
          <span className="legend-label">Americas</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot" style={{ backgroundColor: '#F59E0B' }}></span>
          <span className="legend-label">Others</span>
        </div>
      </div>
    </div>
  );
}

export default CompanyWorldMap;