// Compact screens start on the list with filters folded; wider screens show the map and list side by side.
if(typeof document!=='undefined'){
 const filters=document.getElementById('signal-filter-panel');
 const compact=matchMedia('(max-width:650px)');
 const sortLabel=document.getElementById('sort').closest('label'),sortHome=sortLabel.parentElement;
 const resizeFilters=()=>{filters.open=!compact.matches;window.setSignalLayout?.(compact.matches?'list':'split');if(compact.matches)document.querySelector('.log-filters').insertBefore(sortLabel,document.getElementById('reset'));else sortHome.append(sortLabel);};
 compact.addEventListener('change',resizeFilters);resizeFilters();
}
