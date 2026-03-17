import React, { useState, useRef, useEffect } from 'react';
import CONTACTS from './contacts';

/**
 * 邮箱自动补全输入组件
 * 支持模糊匹配联系人列表
 */
function EmailAutocomplete({ 
  value, 
  onChange, 
  placeholder = "输入姓名或邮箱...",
  disabled = false,
  label = "收件人",
  multiple = false  // 是否支持多个邮箱（用分号分隔）
}) {
  const [inputValue, setInputValue] = useState(value || '');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const inputRef = useRef(null);
  const suggestionsRef = useRef(null);
  const isSelectingRef = useRef(false);  // 用于追踪是否正在选择

  // 同步外部 value
  useEffect(() => {
    setInputValue(value || '');
  }, [value]);

  // 模糊搜索
  const searchContacts = (query) => {
    if (!query || query.length < 1) return [];
    
    const searchTerm = query.toLowerCase().trim();
    
    // 如果是多邮箱模式，只搜索最后一个
    let actualSearchTerm = searchTerm;
    if (multiple && searchTerm.includes(';')) {
      const parts = searchTerm.split(';');
      actualSearchTerm = parts[parts.length - 1].trim();
      if (!actualSearchTerm) return [];
    }
    
    return CONTACTS.filter(contact => {
      const nameMatch = contact.name.toLowerCase().includes(actualSearchTerm);
      const emailMatch = contact.email.toLowerCase().includes(actualSearchTerm);
      // 首字母匹配（如输入 "vyf" 匹配 "Vincent Y Feng"）
      const initials = contact.name.split(' ').map(w => w[0]).join('').toLowerCase();
      const initialsMatch = initials.includes(actualSearchTerm);
      
      return nameMatch || emailMatch || initialsMatch;
    }).slice(0, 15); // 最多显示15个结果
  };

  // 输入变化
  const handleInputChange = (e) => {
    const newValue = e.target.value;
    setInputValue(newValue);
    
    const results = searchContacts(newValue);
    setSuggestions(results);
    setShowSuggestions(results.length > 0);
    setSelectedIndex(-1);
  };

  // 选择建议
  const handleSelectSuggestion = (contact) => {
    isSelectingRef.current = true;  // 标记正在选择
    
    let newValue;
    
    if (multiple && inputValue.includes(';')) {
      // 多邮箱模式：替换最后一个
      const parts = inputValue.split(';');
      parts[parts.length - 1] = ' ' + contact.email;
      newValue = parts.join(';') + '; ';
    } else {
      newValue = contact.email;
    }
    
    setInputValue(newValue);
    onChange(newValue.replace(/;\s*$/, '').trim()); // 移除末尾分号
    setShowSuggestions(false);
    setSuggestions([]);
    
    // 延迟聚焦，确保状态更新完成
    setTimeout(() => {
      inputRef.current?.focus();
      isSelectingRef.current = false;
    }, 10);
  };

  // 键盘导航
  const handleKeyDown = (e) => {
    if (!showSuggestions || suggestions.length === 0) {
      if (e.key === 'Enter') {
        onChange(inputValue);
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setSelectedIndex(prev => 
          prev < suggestions.length - 1 ? prev + 1 : 0
        );
        break;
      case 'ArrowUp':
        e.preventDefault();
        setSelectedIndex(prev => 
          prev > 0 ? prev - 1 : suggestions.length - 1
        );
        break;
      case 'Enter':
        e.preventDefault();
        if (selectedIndex >= 0 && selectedIndex < suggestions.length) {
          handleSelectSuggestion(suggestions[selectedIndex]);
        } else {
          onChange(inputValue);
          setShowSuggestions(false);
        }
        break;
      case 'Escape':
        setShowSuggestions(false);
        break;
      case 'Tab':
        if (selectedIndex >= 0) {
          e.preventDefault();
          handleSelectSuggestion(suggestions[selectedIndex]);
        }
        break;
    }
  };

  // 失焦处理 - 增加延迟让点击事件先执行
  const handleBlur = (e) => {
    // 延迟隐藏，允许点击建议
    setTimeout(() => {
      if (!isSelectingRef.current) {
        setShowSuggestions(false);
        onChange(inputValue);
      }
    }, 150);
  };

  // 聚焦处理
  const handleFocus = () => {
    if (inputValue) {
      const results = searchContacts(inputValue);
      setSuggestions(results);
      setShowSuggestions(results.length > 0);
    }
  };

  // 鼠标按下时标记正在选择（防止 blur 关闭列表）
  const handleMouseDownSuggestion = (e) => {
    e.preventDefault();  // 阻止默认行为，防止输入框失焦
    isSelectingRef.current = true;
  };

  return (
    <div className="email-autocomplete">
      {label && <label className="email-autocomplete-label">{label}:</label>}
      
      <div className="email-autocomplete-wrapper">
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          onFocus={handleFocus}
          placeholder={placeholder}
          disabled={disabled}
          className="email-autocomplete-input"
          autoComplete="off"
        />
        
        {showSuggestions && suggestions.length > 0 && (
          <ul 
            ref={suggestionsRef}
            className="email-autocomplete-suggestions"
          >
            {suggestions.map((contact, index) => (
              <li
                key={contact.email + index}
                className={`email-suggestion-item ${index === selectedIndex ? 'selected' : ''}`}
                onMouseDown={handleMouseDownSuggestion}
                onClick={() => handleSelectSuggestion(contact)}
                onMouseEnter={() => setSelectedIndex(index)}
              >
                <span className="suggestion-name">{contact.name}</span>
                <span className="suggestion-email">{contact.email}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      
      {multiple && (
        <span className="email-autocomplete-hint">
          多个邮箱用分号 (;) 分隔
        </span>
      )}
    </div>
  );
}

export default EmailAutocomplete;